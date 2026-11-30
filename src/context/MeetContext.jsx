// MeetContext — group calls (Google Meet style).
//
// Full-mesh WebRTC: one RTCPeerConnection per other participant. The person
// joining sends offers to everyone already in the call; existing members
// answer. Every connection gets one audio and one video transceiver up front,
// so turning the camera on/off or sharing the screen only swaps tracks
// (replaceTrack) and never needs renegotiation.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import toast from "react-hot-toast";
import { useSocket } from "./SocketContext";
import { useAuth } from "./AuthContext";
import { getIceServers, prefetchIceServers } from "../utils/iceServers";
import { soundsEnabled } from "../utils/sounds";
import {
  SESSION_LABELS,
  heldElsewhere,
  heldHere,
  holdSession,
  raiseConflict,
  releaseSession,
} from "../utils/liveSessionLock";

/** A short, soft two-tone chime for call invites (no audio file needed). */
function playChime() {
  try {
    if (!soundsEnabled()) return;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    [[880, 0], [1175, 0.18], [880, 0.6], [1175, 0.78]].forEach(([f, t]) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "sine";
      o.frequency.value = f;
      g.gain.setValueAtTime(0, ctx.currentTime + t);
      g.gain.linearRampToValueAtTime(0.18, ctx.currentTime + t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t + 0.35);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + t);
      o.stop(ctx.currentTime + t + 0.4);
    });
    setTimeout(() => ctx.close().catch(() => {}), 1500);
  } catch { /* audio blocked */ }
}

const MeetContext = createContext(null);
export const useMeet = () => useContext(MeetContext);

const VIDEO_CONSTRAINTS = { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 24 } };
const AUDIO_CONSTRAINTS = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };

export const mediaSupported = () => typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia;
export const screenShareSupported = () => typeof navigator !== "undefined" && !!navigator.mediaDevices?.getDisplayMedia;

function describeMediaError(err) {
  const n = err?.name;
  if (n === "NotAllowedError" || n === "SecurityError") return "Camera or microphone permission was blocked. Allow it in your browser's site settings.";
  if (n === "NotFoundError" || n === "OverconstrainedError") return "No camera or microphone was found on this device.";
  if (n === "NotReadableError") return "Your camera or microphone is being used by another app.";
  return "Couldn't start your camera or microphone.";
}

export function MeetProvider({ children }) {
  const { socket } = useSocket() || {};
  const { user } = useAuth();

  // session: null | { groupId, groupName, kind, stage: "prejoin" | "joining" | "in" }
  const [session, setSession] = useState(null);
  const [audioOn, setAudioOn] = useState(true);
  const [videoOn, setVideoOn] = useState(true);
  const [screenOn, setScreenOn] = useState(false);
  const [hand, setHand] = useState(false);
  const [localStream, setLocalStream] = useState(null); // what the self tile shows
  const [peers, setPeers] = useState({}); // socketId -> { info, stream, state }
  const [startedAt, setStartedAt] = useState(null);
  const [speaking, setSpeaking] = useState(() => new Set());
  const [reactions, setReactions] = useState([]);
  const [mediaError, setMediaError] = useState("");
  const [selfId, setSelfId] = useState(null);
  const [preparing, setPreparing] = useState(false); // camera/mic still starting in the lobby
  const [myRole, setMyRole] = useState("participant"); // host | cohost | participant
  const [waitingList, setWaitingList] = useState([]); // people asking to join (hosts see this)
  const [notices, setNotices] = useState([]); // "Ada joined", "Ben left"… shown in the room
  const mediaReadyRef = useRef(Promise.resolve());

  const sessionRef = useRef(null);
  const audioTrackRef = useRef(null);
  const camTrackRef = useRef(null);
  const screenTrackRef = useRef(null);
  const pcsRef = useRef(new Map()); // socketId -> { pc, stream, pending: [], offerer }
  const iceRef = useRef(null);
  const stateRef = useRef({ audioOn: true, videoOn: true, screenOn: false, hand: false });
  const socketRef = useRef(socket);
  const peersRef = useRef({});
  // `leave` is defined below `openMeeting`, but the cross-tab lock needs a way
  // to end this call when another tab asks for the session.
  const leaveRef = useRef(null);
  const joinRef = useRef(null);
  useEffect(() => {
    socketRef.current = socket;
  }, [socket]);
  useEffect(() => {
    peersRef.current = peers;
  }, [peers]);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);
  useEffect(() => {
    stateRef.current = { audioOn, videoOn, screenOn, hand };
  }, [audioOn, videoOn, screenOn, hand]);

  const currentVideoTrack = () => screenTrackRef.current || camTrackRef.current || null;

  /** Short-lived activity line in the room ("Ada joined", "You were muted…"). */
  const addNotice = useCallback((text, kind = "info") => {
    const id = Math.random().toString(36).slice(2);
    setNotices((n) => [...n.slice(-3), { id, text, kind }]);
    setTimeout(() => setNotices((n) => n.filter((x) => x.id !== id)), 4500);
  }, []);

  const refreshLocalStream = useCallback(() => {
    const tracks = [audioTrackRef.current, currentVideoTrack()].filter(Boolean);
    setLocalStream(tracks.length ? new MediaStream(tracks) : null);
  }, []);

  const videoSenders = () => {
    const out = [];
    for (const { pc } of pcsRef.current.values()) {
      for (const t of pc.getTransceivers()) {
        if (t.receiver?.track?.kind === "video" && t.sender) out.push(t.sender);
      }
    }
    return out;
  };

  const applyVideoTrack = useCallback(async () => {
    const track = currentVideoTrack();
    await Promise.all(videoSenders().map((s) => s.replaceTrack(track).catch(() => {})));
    refreshLocalStream();
  }, [refreshLocalStream]);

  const stopTrack = (ref) => {
    if (ref.current) {
      ref.current.onended = null;
      ref.current.stop();
      ref.current = null;
    }
  };

  const stopAllMedia = () => {
    stopTrack(audioTrackRef);
    stopTrack(camTrackRef);
    stopTrack(screenTrackRef);
    setLocalStream(null);
  };

  const emitUpdate = (patch) => {
    const s = sessionRef.current;
    const sock = socketRef.current;
    if (sock && s?.stage === "in") sock.emit("meet:update", { groupId: s.groupId, ...patch });
  };

  // ── Media ──────────────────────────────────────────────────────────
  const startCamera = useCallback(async () => {
    try {
      const st = await navigator.mediaDevices.getUserMedia({ video: VIDEO_CONSTRAINTS });
      camTrackRef.current = st.getVideoTracks()[0];
      return true;
    } catch (err) {
      setMediaError(describeMediaError(err));
      return false;
    }
  }, []);

  const startMic = useCallback(async () => {
    try {
      const st = await navigator.mediaDevices.getUserMedia({ audio: AUDIO_CONSTRAINTS });
      audioTrackRef.current = st.getAudioTracks()[0];
      return true;
    } catch (err) {
      setMediaError(describeMediaError(err));
      return false;
    }
  }, []);

  const toggleMic = useCallback(async () => {
    if (!audioTrackRef.current) {
      const ok = await startMic();
      if (!ok) return;
      // Give every connection the new track.
      for (const { pc } of pcsRef.current.values()) {
        for (const t of pc.getTransceivers()) {
          if (t.receiver?.track?.kind === "audio") t.sender.replaceTrack(audioTrackRef.current).catch(() => {});
        }
      }
      setAudioOn(true);
      emitUpdate({ audio: true });
      refreshLocalStream();
      return;
    }
    const next = !audioTrackRef.current.enabled;
    audioTrackRef.current.enabled = next;
    setAudioOn(next);
    emitUpdate({ audio: next });
  }, [startMic, refreshLocalStream]);

  const toggleCam = useCallback(async () => {
    if (camTrackRef.current) {
      stopTrack(camTrackRef); // turns the camera light off
      setVideoOn(false);
      emitUpdate({ video: false });
    } else {
      setMediaError("");
      const ok = await startCamera();
      if (!ok) return;
      setVideoOn(true);
      emitUpdate({ video: true });
    }
    await applyVideoTrack();
  }, [startCamera, applyVideoTrack]);

  const stopScreen = useCallback(async () => {
    stopTrack(screenTrackRef);
    setScreenOn(false);
    emitUpdate({ screen: false });
    await applyVideoTrack();
  }, [applyVideoTrack]);

  const toggleScreen = useCallback(async () => {
    if (screenTrackRef.current) return stopScreen();
    if (!screenShareSupported()) {
      toast.error("Screen sharing isn't supported on this device.");
      return;
    }
    try {
      const st = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 15 }, audio: false });
      const track = st.getVideoTracks()[0];
      track.contentHint = "detail";
      track.onended = () => stopScreen();
      screenTrackRef.current = track;
      setScreenOn(true);
      emitUpdate({ screen: true });
      await applyVideoTrack();
    } catch {
      /* user cancelled the picker */
    }
  }, [applyVideoTrack, stopScreen]);

  const toggleHand = useCallback(() => {
    setHand((h) => {
      emitUpdate({ hand: !h });
      return !h;
    });
  }, []);

  const react = useCallback(
    (emoji) => {
      const s = sessionRef.current;
      if (socket && s?.stage === "in") socket.emit("meet:react", { groupId: s.groupId, emoji });
    },
    [socket]
  );

  // ── Peer connections ──────────────────────────────────────────────
  const setPeer = (id, fn) =>
    setPeers((prev) => {
      const cur = prev[id];
      const next = fn(cur);
      if (!next) {
        if (!cur) return prev;
        const { [id]: _gone, ...rest } = prev;
        return rest;
      }
      return { ...prev, [id]: next };
    });

  const signal = (to, data) => {
    const s = sessionRef.current;
    const sock = socketRef.current;
    if (sock && s) sock.emit("meet:signal", { groupId: s.groupId, to, data });
  };

  const closePeer = (id) => {
    const entry = pcsRef.current.get(id);
    if (entry) {
      entry.pc.onicecandidate = entry.pc.ontrack = entry.pc.onconnectionstatechange = null;
      try { entry.pc.close(); } catch { /* already closed */ }
      pcsRef.current.delete(id);
    }
    setPeer(id, () => null);
  };

  const createPeer = (id, info, offerer) => {
    const existing = pcsRef.current.get(id);
    if (existing) return existing;
    const pc = new RTCPeerConnection({ iceServers: iceRef.current || [] });
    const stream = new MediaStream();
    const entry = { pc, stream, pending: [], offerer };
    pcsRef.current.set(id, entry);

    pc.onicecandidate = (e) => {
      if (e.candidate) signal(id, { type: "candidate", candidate: e.candidate });
    };
    pc.ontrack = (e) => {
      if (!stream.getTracks().includes(e.track)) stream.addTrack(e.track);
      setPeer(id, (p) => ({ ...(p || { info }), stream }));
    };
    pc.onconnectionstatechange = async () => {
      const st = pc.connectionState;
      setPeer(id, (p) => (p ? { ...p, state: st } : p));
      if (st === "failed" && entry.offerer) {
        try {
          const offer = await pc.createOffer({ iceRestart: true });
          await pc.setLocalDescription(offer);
          signal(id, { type: "offer", sdp: pc.localDescription });
        } catch { /* gives up; the peer can rejoin */ }
      }
    };
    setPeer(id, (p) => ({ ...(p || {}), info, stream, state: "connecting" }));
    return entry;
  };

  const callPeer = async (peerInfo) => {
    const entry = createPeer(peerInfo.socketId, peerInfo, true);
    const { pc } = entry;
    const a = pc.addTransceiver("audio", { direction: "sendrecv" });
    const v = pc.addTransceiver("video", { direction: "sendrecv" });
    await a.sender.replaceTrack(audioTrackRef.current || null);
    await v.sender.replaceTrack(currentVideoTrack());
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    signal(peerInfo.socketId, { type: "offer", sdp: pc.localDescription });
  };

  const flushCandidates = async (entry) => {
    const list = entry.pending.splice(0);
    for (const c of list) await entry.pc.addIceCandidate(c).catch(() => {});
  };

  const onSignal = useCallback(
    async ({ groupId, from, data }) => {
      const s = sessionRef.current;
      if (!s || s.groupId !== groupId || !data) return;
      try {
        if (data.type === "offer") {
          const entry = pcsRef.current.get(from) || createPeer(from, peersRef.current[from]?.info || { socketId: from, name: "Guest" }, false);
          const { pc } = entry;
          await pc.setRemoteDescription(data.sdp);
          for (const t of pc.getTransceivers()) {
            const kind = t.receiver?.track?.kind;
            if (!kind) continue;
            t.direction = "sendrecv";
            await t.sender.replaceTrack(kind === "audio" ? audioTrackRef.current || null : currentVideoTrack());
          }
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          signal(from, { type: "answer", sdp: pc.localDescription });
          await flushCandidates(entry);
        } else if (data.type === "answer") {
          const entry = pcsRef.current.get(from);
          if (!entry) return;
          await entry.pc.setRemoteDescription(data.sdp);
          await flushCandidates(entry);
        } else if (data.type === "candidate") {
          const entry = pcsRef.current.get(from);
          if (!entry) return;
          if (entry.pc.remoteDescription) await entry.pc.addIceCandidate(data.candidate).catch(() => {});
          else entry.pending.push(data.candidate);
        }
      } catch (err) {
        console.warn("meet signal error:", err?.message);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  // ── Session lifecycle ─────────────────────────────────────────────
  const resetCall = () => {
    for (const id of [...pcsRef.current.keys()]) closePeer(id);
    pcsRef.current.clear();
    setPeers({});
    setSpeaking(new Set());
    setReactions([]);
    setStartedAt(null);
    setScreenOn(false);
    setHand(false);
    setSelfId(null);
    setWaitingList([]);
    setNotices([]);
    setMyRole("participant");
  };

  /** End the call locally but keep a screen explaining why (removed, ended…). */
  const endWithReason = (reason, message) => {
    resetCall();
    stopAllMedia();
    releaseSession();
    setSession((cur) => (cur ? { ...cur, stage: "ended", endReason: reason, endMessage: message } : cur));
    sessionRef.current = sessionRef.current ? { ...sessionRef.current, stage: "ended" } : null;
  };

  /** Opens the lobby (camera preview) for a group's call. */
  const openMeeting = useCallback(
    async (groupId, { groupName = "Group call", video = true, code = null, meetingId = null } = {}) => {
      const cur = sessionRef.current;
      if (cur?.stage === "ended") {
        setSession(null);
        sessionRef.current = null;
      } else if (cur && cur.stage !== "prejoin") {
        if (cur.groupId === groupId) return; // already in it
        toast.error("Leave your current call first.");
        return;
      }
      if (!mediaSupported()) {
        toast.error("Calls need a secure (https) page and a browser that supports camera access.");
        return;
      }
      // A 1:1 call or a broadcast in *this* tab already has the camera.
      // Switching tabs is no help here, so say what to do instead.
      const mine = heldHere();
      if (mine && mine.kind !== "meeting") {
        toast.error(`Leave your ${SESSION_LABELS[mine.kind] || "session"} first.`);
        return;
      }
      // One live session per person, whatever tab it's in. Another tab holding
      // one means a choice to make, so hand it to the switch dialog rather
      // than starting a second camera here.
      const otherTab = heldElsewhere();
      if (otherTab) {
        raiseConflict({
          holder: otherTab,
          attempt: { kind: "meeting", id: groupId, label: groupName, video },
        });
        return;
      }
      prefetchIceServers();
      setMediaError("");
      setSession({
        groupId,
        groupName,
        kind: video ? "video" : "audio",
        stage: "prejoin",
        isMeeting: String(groupId).startsWith("mt_"),
        meetingId: meetingId || (String(groupId).startsWith("mt_") ? String(groupId).slice(3) : null),
        code,
      });
      // Claimed from the lobby onward: the preview already holds the camera.
      holdSession(
        { kind: "meeting", id: groupId, label: groupName, video },
        () => leaveRef.current?.()
      );
      stopAllMedia();
      setAudioOn(true);
      setPreparing(true);
      // Joining waits on this, so nobody enters the call before their camera
      // and mic are ready (otherwise others would see "camera off").
      const ready = (async () => {
        await startMic();
        if (video) {
          const ok = await startCamera();
          setVideoOn(ok);
        } else {
          setVideoOn(false);
        }
        refreshLocalStream();
      })();
      mediaReadyRef.current = ready.catch(() => {});
      try {
        await ready;
      } finally {
        setPreparing(false);
      }
    },
    [startMic, startCamera, refreshLocalStream]
  );

  const leave = useCallback(() => {
    const s = sessionRef.current;
    if (s && socket && !["prejoin", "ended"].includes(s.stage)) socket.emit("meet:leave", { groupId: s.groupId });
    resetCall();
    stopAllMedia();
    setSession(null);
    releaseSession({ kind: "meeting" });
  }, [socket]);
  leaveRef.current = leave;

  const join = useCallback(async () => {
    const s = sessionRef.current;
    if (!s || !socket) return;
    if (!socket.connected) {
      toast.error("You're offline. Check your connection and try again.");
      return;
    }
    setSession({ ...s, stage: "joining" });
    await mediaReadyRef.current;
    iceRef.current = await getIceServers();
    // Read the real tracks (state can lag a render behind): the camera track
    // only exists while the camera is on; a muted mic is a disabled track.
    const audio = !!audioTrackRef.current && audioTrackRef.current.enabled;
    const video = !!camTrackRef.current;
    setVideoOn(video);
    socket.emit("meet:join", { groupId: s.groupId, audio, video }, async (res) => {
      if (res?.waiting) {
        // Waiting room: a host has to let us in (meet:admitted re-joins).
        setSession((cur) => (cur ? { ...cur, stage: "waiting", hostsPresent: !!res.hostsPresent } : cur));
        sessionRef.current = { ...sessionRef.current, stage: "waiting" };
        return;
      }
      if (!res?.ok) {
        if (["REMOVED", "ENDED", "CANCELLED", "BLOCKED", "NOT_INVITED", "NOT_FOUND"].includes(res?.code)) {
          endWithReason(res.code, res.error);
          return;
        }
        toast.error(res?.error || "Couldn't join the call");
        setSession((cur) => (cur ? { ...cur, stage: "prejoin" } : cur));
        return;
      }
      setMyRole(res.role || "participant");
      setSelfId(res.selfId);
      setStartedAt(res.startedAt || Date.now());
      setSession((cur) => (cur ? { ...cur, stage: "in", kind: res.kind || cur.kind } : cur));
      sessionRef.current = { ...sessionRef.current, stage: "in" };
      for (const p of res.peers || []) {
        callPeer(p).catch((err) => console.warn("meet offer failed:", err?.message));
      }
    });
  }, [socket]);

  // Socket events while in a call
  useEffect(() => {
    if (!socket) return;
    const inCall = (gid) => sessionRef.current?.groupId === gid && sessionRef.current?.stage === "in";
    const onJoined = ({ groupId, peer }) => {
      if (!inCall(groupId)) return;
      setPeer(peer.socketId, (p) => ({ ...(p || {}), info: peer, state: p?.state || "connecting" }));
      addNotice(`${peer.name} joined`, "join");
    };
    const onLeft = ({ groupId, socketId, name, reason }) => {
      if (!inCall(groupId)) return;
      const who = name || peersRef.current[socketId]?.info?.name || "Someone";
      closePeer(socketId);
      addNotice(reason === "removed" ? `${who} was removed` : `${who} left`, "leave");
    };
    const onUpdated = ({ groupId, peer }) => {
      if (!inCall(groupId)) return;
      const before = peersRef.current[peer.socketId]?.info;
      setPeer(peer.socketId, (p) => (p ? { ...p, info: peer } : p));
      if (peer.hand && !before?.hand) addNotice(`${peer.name} raised a hand`, "hand");
      if (before && before.role !== peer.role && peer.role === "cohost") addNotice(`${peer.name} is now a co-host`);
      if (peer.socketId === socket.id) setMyRole(peer.role);
    };
    const onReaction = ({ groupId, socketId, emoji }) => {
      if (!inCall(groupId)) return;
      const id = Math.random().toString(36).slice(2);
      const name = socketId === socket.id ? "You" : peersRef.current[socketId]?.info?.name || "";
      setReactions((r) => [...r.slice(-12), { id, emoji, name, x: 10 + Math.random() * 30 }]);
      setTimeout(() => setReactions((r) => r.filter((x) => x.id !== id)), 3200);
    };
    const onKicked = ({ groupId, reason }) => {
      if (sessionRef.current?.groupId !== groupId) return;
      endWithReason(reason === "withdrawn" ? "WITHDRAWN" : "REMOVED_LIVE");
    };
    const onEnded = ({ groupId, reason }) => {
      const s = sessionRef.current;
      if (s?.groupId !== groupId || !["in", "waiting", "joining"].includes(s.stage)) return;
      endWithReason(reason === "deleted" ? "DELETED" : reason === "cancelled" ? "CANCELLED" : "HOST_ENDED");
    };
    // Waiting room (hosts): who's asking to join.
    const onWaiting = ({ groupId, waiting }) => {
      if (!inCall(groupId)) return;
      setWaitingList((prev) => {
        const fresh = (waiting || []).filter((w) => !prev.some((p) => p.socketId === w.socketId));
        if (fresh.length) {
          playChime();
          addNotice(`${fresh[0].name}${fresh.length > 1 ? ` and ${fresh.length - 1} more` : ""} wants to join`, "waiting");
        }
        return waiting || [];
      });
    };
    // Waiting room (guest): let in → join for real; or turned away.
    const onAdmitted = ({ groupId }) => {
      if (sessionRef.current?.groupId !== groupId || sessionRef.current?.stage !== "waiting") return;
      setTimeout(() => joinRef.current?.(), 0);
    };
    const onDenied = ({ groupId }) => {
      if (sessionRef.current?.groupId !== groupId) return;
      endWithReason("DENIED");
    };
    // Host controls aimed at me.
    const onForceMute = ({ groupId, by }) => {
      if (!inCall(groupId)) return;
      if (audioTrackRef.current?.enabled) {
        audioTrackRef.current.enabled = false;
        setAudioOn(false);
        emitUpdate({ audio: false });
      }
      addNotice(`${by || "The host"} muted you`, "mute");
    };
    const onLowerHand = ({ groupId, by }) => {
      if (!inCall(groupId)) return;
      setHand(false);
      emitUpdate({ hand: false });
      addNotice(`${by || "The host"} lowered your hand`);
    };
    socket.on("meet:waiting", onWaiting);
    socket.on("meet:admitted", onAdmitted);
    socket.on("meet:denied", onDenied);
    socket.on("meet:force-mute", onForceMute);
    socket.on("meet:lower-hand", onLowerHand);
    const onStarted = ({ groupId, groupName, kind, startedBy }) => {
      if (sessionRef.current) return;
      toast(
        (t) => (
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 600 }}>{groupName}</div>
              <div style={{ fontSize: 13, opacity: 0.8 }}>
                {startedBy?.name || "Someone"} started a {kind === "audio" ? "voice" : "video"} call
              </div>
            </div>
            <button
              type="button"
              className="pro-btn pro-btn-primary pro-btn-sm"
              onClick={() => {
                toast.dismiss(t.id);
                openMeeting(groupId, { groupName, video: kind !== "audio" });
              }}
            >
              Join
            </button>
          </div>
        ),
        { duration: String(groupId).startsWith("mt_") ? 30000 : 15000, id: `meet-${groupId}` }
      );
    };
    socket.on("meet:signal", onSignal);
    socket.on("meet:peer-joined", onJoined);
    socket.on("meet:peer-left", onLeft);
    socket.on("meet:peer-updated", onUpdated);
    socket.on("meet:reaction", onReaction);
    socket.on("meet:kicked", onKicked);
    socket.on("meet:ended", onEnded);
    socket.on("meet:started", onStarted);
    // Someone in a call is ringing you personally.
    const onInvited = ({ groupId, groupName, kind, from }) => {
      if (sessionRef.current?.groupId === groupId && sessionRef.current?.stage !== "prejoin") return;
      playChime();
      toast(
        (t) => (
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 600 }}>{from?.name || "Someone"} is calling you</div>
              <div style={{ fontSize: 13, opacity: 0.8 }}>{kind === "audio" ? "Voice" : "Video"} call · {groupName}</div>
            </div>
            <button type="button" className="pro-btn pro-btn-secondary pro-btn-sm" onClick={() => toast.dismiss(t.id)}>Not now</button>
            <button
              type="button"
              className="pro-btn pro-btn-primary pro-btn-sm"
              onClick={() => {
                toast.dismiss(t.id);
                openMeeting(groupId, { groupName, video: kind !== "audio" });
              }}
            >
              Join
            </button>
          </div>
        ),
        { duration: 30000, id: `meet-${groupId}` }
      );
    };
    socket.on("meet:invited", onInvited);
    return () => {
      socket.off("meet:waiting", onWaiting);
      socket.off("meet:admitted", onAdmitted);
      socket.off("meet:denied", onDenied);
      socket.off("meet:force-mute", onForceMute);
      socket.off("meet:lower-hand", onLowerHand);
      socket.off("meet:invited", onInvited);
      socket.off("meet:signal", onSignal);
      socket.off("meet:peer-joined", onJoined);
      socket.off("meet:peer-left", onLeft);
      socket.off("meet:peer-updated", onUpdated);
      socket.off("meet:reaction", onReaction);
      socket.off("meet:kicked", onKicked);
      socket.off("meet:ended", onEnded);
      socket.off("meet:started", onStarted);
    };
  }, [socket, onSignal, openMeeting, addNotice]);

  // If the socket reconnects mid-call, the server has dropped us: rejoin.
  useEffect(() => {
    const onReconnect = () => {
      const s = sessionRef.current;
      // In the call or in the waiting room: the server dropped us — get back in line.
      if (!s || (s.stage !== "in" && s.stage !== "waiting")) return;
      for (const id of [...pcsRef.current.keys()]) closePeer(id);
      setSession({ ...s, stage: "prejoin" });
      sessionRef.current = { ...s, stage: "prejoin" };
      setTimeout(() => join(), 300);
    };
    window.addEventListener("socketReconnected", onReconnect);
    return () => window.removeEventListener("socketReconnected", onReconnect);
  }, [join]);

  // Active speaker detection (local + remote audio levels).
  useEffect(() => {
    if (session?.stage !== "in") return;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const meters = new Map();
    const attach = (id, track) => {
      if (!track || meters.has(id)) return;
      try {
        const src = ctx.createMediaStreamSource(new MediaStream([track]));
        const an = ctx.createAnalyser();
        an.fftSize = 512;
        src.connect(an);
        meters.set(id, { an, buf: new Uint8Array(an.fftSize), track });
      } catch { /* ignore */ }
    };
    const timer = setInterval(() => {
      if (audioTrackRef.current) attach("self", audioTrackRef.current);
      for (const [id, { stream }] of pcsRef.current) attach(id, stream.getAudioTracks()[0]);
      const now = new Set();
      for (const [id, m] of meters) {
        if (m.track.readyState === "ended") { meters.delete(id); continue; }
        if (id === "self" && !stateRef.current.audioOn) continue;
        m.an.getByteTimeDomainData(m.buf);
        let sum = 0;
        for (let i = 0; i < m.buf.length; i++) { const v = (m.buf[i] - 128) / 128; sum += v * v; }
        if (Math.sqrt(sum / m.buf.length) > 0.04) now.add(id);
      }
      setSpeaking((prev) => (prev.size === now.size && [...now].every((x) => prev.has(x)) ? prev : now));
    }, 250);
    return () => {
      clearInterval(timer);
      ctx.close().catch(() => {});
    };
  }, [session?.stage]);

  // Leave cleanly if the tab closes.
  useEffect(() => {
    const onUnload = () => {
      const s = sessionRef.current;
      if (s && socket && s.stage === "in") socket.emit("meet:leave", { groupId: s.groupId });
    };
    window.addEventListener("pagehide", onUnload);
    return () => window.removeEventListener("pagehide", onUnload);
  }, [socket]);

  // Signed out → end everything.
  useEffect(() => {
    if (!user && sessionRef.current) leave();
  }, [user, leave]);

  useEffect(() => { joinRef.current = join; }, [join]);

  /** Host / co-host controls: mute, mute-all, lower-hand, remove, admit, deny, admit-all, end, make-cohost, remove-cohost. */
  const hostAction = useCallback((action, socketId) => new Promise((resolve) => {
    const s = sessionRef.current;
    const sock = socketRef.current;
    if (!sock || s?.stage !== "in") return resolve({ ok: false });
    sock.emit("meet:host", { groupId: s.groupId, action, socketId }, (res) => {
      if (!res?.ok) toast.error(res?.error || "That didn't work");
      resolve(res || { ok: false });
    });
  }), []);

  /** Close the "meeting ended / you were removed" screen. */
  const dismiss = useCallback(() => {
    setSession(null);
    sessionRef.current = null;
  }, []);

  /** Ring group members who aren't in the call (all of them when no ids are given). */
  const invite = useCallback((userIds) => new Promise((resolve) => {
    const s = sessionRef.current;
    const sock = socketRef.current;
    if (!sock || s?.stage !== "in") return resolve({ ok: false });
    sock.emit("meet:invite", { groupId: s.groupId, userIds }, (res) => {
      if (!res?.ok) toast.error(res?.error || "Couldn't send the invite");
      else if (res.rung) toast.success(`Ringing ${res.rung} ${res.rung === 1 ? "person" : "people"}`);
      else toast("Everyone was rung recently — give them a moment", { icon: "⏳" });
      resolve(res || { ok: false });
    });
  }), []);

  const value = useMemo(
    () => ({
      session, selfId, peers, localStream, startedAt, speaking, reactions, mediaError, preparing,
      audioOn, videoOn, screenOn, hand, hasMic: !!audioTrackRef.current,
      myRole, isHost: myRole === "host" || myRole === "cohost", waitingList, notices,
      openMeeting, join, leave, toggleMic, toggleCam, toggleScreen, toggleHand, react, setMediaError, invite,
      hostAction, dismiss,
    }),
    [session, selfId, peers, localStream, startedAt, speaking, reactions, mediaError, preparing, audioOn, videoOn, screenOn, hand,
      myRole, waitingList, notices,
      openMeeting, join, leave, toggleMic, toggleCam, toggleScreen, toggleHand, react, invite, hostAction, dismiss]
  );

  return <MeetContext.Provider value={value}>{children}</MeetContext.Provider>;
}
