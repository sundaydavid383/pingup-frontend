// LiveContext — "Live now" in the feed: going live (host) and watching (viewer).
//
// The host's camera is sent peer-to-peer to each viewer. When a viewer joins,
// the server tells the host, the host sends that viewer an offer, and the
// viewer answers (see server/services/liveStream.js).
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import toast from "react-hot-toast";
import { useSocket } from "./SocketContext";
import { useAuth } from "./AuthContext";
import { getIceServers, prefetchIceServers } from "../utils/iceServers";
import {
  SESSION_LABELS,
  heldElsewhere,
  heldHere,
  holdSession,
  raiseConflict,
  releaseSession,
} from "../utils/liveSessionLock";

const LiveContext = createContext(null);
export const useLive = () => useContext(LiveContext);

const mediaError = (err) => {
  const n = err?.name;
  if (n === "NotAllowedError" || n === "SecurityError") return "Camera or microphone permission was blocked. Allow it in your browser's site settings to go live.";
  if (n === "NotFoundError") return "No camera was found on this device.";
  if (n === "NotReadableError") return "Your camera is being used by another app.";
  return "Couldn't start your camera.";
};

export function LiveProvider({ children }) {
  const { socket, connected } = useSocket() || {};
  const { user } = useAuth();
  const socketRef = useRef(socket);
  useEffect(() => { socketRef.current = socket; }, [socket]);

  const [lives, setLives] = useState([]);
  // studio: null | { stage: "setup"|"starting"|"live", liveId, startedAt, error }
  const [studio, setStudio] = useState(null);
  const [hostStream, setHostStream] = useState(null);
  const [micOn, setMicOn] = useState(true);
  const [facing, setFacing] = useState("user");
  // watching: null | { stage: "joining"|"watching"|"ended"|"error", liveId, live, error }
  const [watching, setWatching] = useState(null);
  const [remoteStream, setRemoteStream] = useState(null);
  const [comments, setComments] = useState([]);
  const [viewerCount, setViewerCount] = useState(0);
  const [hearts, setHearts] = useState([]);
  const [audience, setAudience] = useState([]); // host only: who is watching now
  const [pinnedId, setPinnedId] = useState(null); // pinned comment id
  const [restricted, setRestricted] = useState(false); // viewer: host muted my comments
  const [guests, setGuests] = useState([]); // guest speakers (host + viewers see this)
  const [guestStreams, setGuestStreams] = useState({}); // guestId -> MediaStream (rendered tiles)
  const [guestInvite, setGuestInvite] = useState(null); // viewer: pending invite { liveId, from, title }

  const hostStreamRef = useRef(null);
  const hostPcs = useRef(new Map()); // viewer socketId -> { pc, pending: [] }
  const viewerPc = useRef(null); // { pc, pending: [] }
  // Guest-speaker media: guest publishes to host; host relays to each viewer.
  // Everything is keyed by guestId so multiple guests stay independent.
  const guestPubPc = useRef(null); // guest side: pc sending my media to the host
  const guestHostPcs = useRef(new Map()); // host side: guestId -> { pc, stream, pending }
  const guestRelays = useRef(new Map()); // host side: `${guestId}:${viewerSocket}` -> { pc, pending }
  const viewerGuestPcs = useRef(new Map()); // viewer side: guestId -> { pc, stream, pending }
  const studioRef = useRef(null);
  const watchingRef = useRef(null);
  // The lock needs to end this tab's live session on request; both enders are
  // defined further down.
  const endLiveRef = useRef(null);
  const stopWatchingRef = useRef(null);
  useEffect(() => { studioRef.current = studio; }, [studio]);
  useEffect(() => { watchingRef.current = watching; }, [watching]);

  // ── List ───────────────────────────────────────────────────────────
  const refreshList = useCallback(() => {
    const s = socketRef.current;
    if (!s?.connected) return;
    s.emit("live:list", {}, (res) => res?.ok && setLives(res.lives || []));
  }, []);

  useEffect(() => {
    if (!socket) return;
    let t = null;
    const onChanged = () => {
      clearTimeout(t);
      t = setTimeout(refreshList, 400);
    };
    socket.on("live:changed", onChanged);
    socket.on("connect", refreshList);
    if (socket.connected) refreshList();
    return () => {
      clearTimeout(t);
      socket.off("live:changed", onChanged);
      socket.off("connect", refreshList);
    };
  }, [socket, refreshList]);

  const addHeart = () => {
    const id = Math.random().toString(36).slice(2);
    setHearts((h) => [...h.slice(-20), { id, x: Math.random() * 40 }]);
    setTimeout(() => setHearts((h) => h.filter((x) => x.id !== id)), 2400);
  };

  // ── Host ───────────────────────────────────────────────────────────
  const stopHostMedia = () => {
    hostStreamRef.current?.getTracks().forEach((t) => t.stop());
    hostStreamRef.current = null;
    setHostStream(null);
  };

  const closeHostPcs = () => {
    for (const { pc } of hostPcs.current.values()) { try { pc.close(); } catch { /* closed */ } }
    hostPcs.current.clear();
  };

  const startPreview = async (mode = facing) => {
    const st = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: mode, width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: { echoCancellation: true, noiseSuppression: true },
    });
    hostStreamRef.current?.getTracks().forEach((t) => t.stop());
    hostStreamRef.current = st;
    setHostStream(st);
    st.getAudioTracks().forEach((t) => (t.enabled = micOn));
    return st;
  };

  const openStudio = useCallback(async () => {
    if (watchingRef.current) return toast.error("Close the live video you're watching first.");
    if (studioRef.current) return;
    if (!navigator.mediaDevices?.getUserMedia) return toast.error("Going live needs a secure (https) page and a browser with camera access.");
    const mineHere = heldHere();
    if (mineHere && mineHere.kind !== "host") {
      return toast.error(`Leave your ${SESSION_LABELS[mineHere.kind] || "session"} first.`);
    }
    // Another tab is already live or in a call — one or the other, not both.
    const otherTab = heldElsewhere();
    if (otherTab) {
      raiseConflict({ holder: otherTab, attempt: { kind: "host", label: "Live video" } });
      return;
    }
    prefetchIceServers();
    setComments([]);
    setViewerCount(0);
    setStudio({ stage: "setup" });
    // Claimed from the setup screen: the camera preview is already running.
    holdSession({ kind: "host", id: "studio", label: "Live video" }, () =>
      endLiveRef.current?.()
    );
    try {
      await startPreview();
    } catch (err) {
      setStudio({ stage: "setup", error: mediaError(err) });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const goLive = useCallback(async ({ title, audience }) => {
    const s = socketRef.current;
    if (!s?.connected) return toast.error("You're offline. Check your connection.");
    if (!hostStreamRef.current) return toast.error("Turn on your camera first.");
    setStudio((st) => ({ ...st, stage: "starting" }));
    await getIceServers();
    s.emit("live:start", { title, audience }, (res) => {
      if (!res?.ok) {
        toast.error(res?.error || "Couldn't go live");
        setStudio((st) => ({ ...st, stage: "setup" }));
        return;
      }
      setAudience([]);
      setGuests([]);
      setGuestStreams({});
      setPinnedId(null);
      setRestricted(false);
      setStudio({ stage: "live", liveId: res.liveId, startedAt: Date.now(), title: res.live?.title, audience: res.live?.audience });
      // Now that it's a real broadcast, name it on the claim.
      holdSession(
        { kind: "host", id: res.liveId, label: res.live?.title || "Live video" },
        () => endLiveRef.current?.()
      );
    });
  }, []);

  const endLive = useCallback(() => {
    const st = studioRef.current;
    if (st?.liveId) socketRef.current?.emit("live:end", { liveId: st.liveId });
    closeHostPcs();
    for (const { pc } of guestHostPcs.current.values()) { try { pc.close(); } catch { /* closed */ } }
    guestHostPcs.current.clear();
    for (const { pc } of guestRelays.current.values()) { try { pc.close(); } catch { /* closed */ } }
    guestRelays.current.clear();
    for (const { pc } of viewerGuestPcs.current.values()) { try { pc.close(); } catch { /* closed */ } }
    viewerGuestPcs.current.clear();
    if (guestPubPc.current) { try { guestPubPc.current.pc.close(); } catch { /* closed */ } guestPubPc.current = null; }
    stopHostMedia();
    setStudio(null);
    setComments([]);
    setAudience([]);
    setGuests([]);
    setGuestStreams({});
    setPinnedId(null);
    releaseSession({ kind: "host" });
  }, []);
  endLiveRef.current = endLive;

  const toggleHostMic = useCallback(() => {
    setMicOn((on) => {
      hostStreamRef.current?.getAudioTracks().forEach((t) => (t.enabled = !on));
      return !on;
    });
  }, []);

  const flipCamera = useCallback(async () => {
    const next = facing === "user" ? "environment" : "user";
    try {
      const st = await navigator.mediaDevices.getUserMedia({ video: { facingMode: next, width: { ideal: 1280 }, height: { ideal: 720 } } });
      const track = st.getVideoTracks()[0];
      const old = hostStreamRef.current?.getVideoTracks()[0];
      for (const { pc } of hostPcs.current.values()) {
        const sender = pc.getSenders().find((x) => x.track?.kind === "video");
        if (sender) await sender.replaceTrack(track);
      }
      if (old) { hostStreamRef.current.removeTrack(old); old.stop(); }
      hostStreamRef.current.addTrack(track);
      setHostStream(new MediaStream(hostStreamRef.current.getTracks()));
      setFacing(next);
    } catch {
      toast.error("This device has only one camera.");
    }
  }, [facing]);

  // Host: viewers joining/leaving, signalling
  useEffect(() => {
    if (!socket) return;
    const onViewerJoined = async ({ liveId, socketId, viewer }) => {
      const st = studioRef.current;
      if (!st || st.liveId !== liveId || !hostStreamRef.current) return;
      if (viewer) setAudience((a) => [...a.filter((x) => x.socketId !== socketId), { socketId, ...viewer }]);
      const old = hostPcs.current.get(socketId);
      if (old) { try { old.pc.close(); } catch { /* closed */ } }
      const pc = new RTCPeerConnection({ iceServers: await getIceServers() });
      const entry = { pc, pending: [] };
      hostPcs.current.set(socketId, entry);
      hostStreamRef.current.getTracks().forEach((t) => pc.addTrack(t, hostStreamRef.current));
      pc.onicecandidate = (e) => e.candidate && socket.emit("live:signal", { liveId, to: socketId, data: { type: "candidate", candidate: e.candidate } });
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === "failed") {
          pc.createOffer({ iceRestart: true })
            .then((o) => pc.setLocalDescription(o))
            .then(() => socket.emit("live:signal", { liveId, to: socketId, data: { type: "offer", sdp: pc.localDescription } }))
            .catch(() => {});
        }
      };
      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        socket.emit("live:signal", { liveId, to: socketId, data: { type: "offer", sdp: pc.localDescription } });
      } catch (err) {
        console.warn("live offer failed:", err?.message);
      }
      // Late-joining viewer: relay every guest already on stage to them.
      for (const [gid, g] of guestHostPcs.current.entries()) {
        if (g.stream.getTracks().length) relayGuestToViewer(gid, g.stream, socketId);
      }
    };
    const onViewerLeft = ({ socketId }) => {
      setAudience((a) => a.filter((x) => x.socketId !== socketId));
      const e = hostPcs.current.get(socketId);
      if (e) { try { e.pc.close(); } catch { /* closed */ } hostPcs.current.delete(socketId); }
      // Drop this viewer's guest relays (keyed `${guestId}:${socketId}`).
      for (const [key, r] of guestRelays.current.entries()) {
        if (key.endsWith(`:${socketId}`)) { try { r.pc.close(); } catch { /* closed */ } guestRelays.current.delete(key); }
      }
    };
    // Host: send one guest's stream to one viewer (relay pc keyed by guest+viewer).
    const relayGuestToViewer = async (guestId, stream, viewerSocket) => {
      const st = studioRef.current;
      if (!st || st.liveId !== liveId) return;
      const key = `${guestId}:${viewerSocket}`;
      try {
        let entry = guestRelays.current.get(key);
        if (!entry) {
          const pc = new RTCPeerConnection({ iceServers: await getIceServers() });
          entry = { pc, pending: [] };
          guestRelays.current.set(key, entry);
          pc.onicecandidate = (e) => e.candidate && socket.emit("live:signal", { liveId, to: viewerSocket, kind: "guest", guestId, data: { type: "candidate", candidate: e.candidate } });
          pc.onconnectionstatechange = () => {
            if (pc.connectionState === "failed") {
              pc.createOffer({ iceRestart: true })
                .then((o) => pc.setLocalDescription(o))
                .then(() => socket.emit("live:signal", { liveId, to: viewerSocket, kind: "guest", guestId, data: { type: "offer", sdp: pc.localDescription } }))
                .catch(() => {});
            }
          };
        }
        stream.getTracks().forEach((t) => {
          if (!entry.pc.getSenders().some((s) => s.track === t)) entry.pc.addTrack(t, stream);
        });
        const offer = await entry.pc.createOffer();
        await entry.pc.setLocalDescription(offer);
        socket.emit("live:signal", { liveId, to: viewerSocket, kind: "guest", guestId, data: { type: "offer", sdp: entry.pc.localDescription } });
      } catch { /* viewer may have left */ }
    };

    const onSignal = async ({ liveId, from, data, kind, guestId }) => {
      try {
        // ── Guest-speaker media (relayed through the host, keyed by guestId) ──
        if (kind === "guest" || data?.kind === "guest") {
          const st = studioRef.current;
          const w = watchingRef.current;
          const gid = guestId || data?.guestId || from;
          if (st?.liveId === liveId && data.type === "offer") {
            // Host: a guest is publishing. Receive it, then relay to viewers.
            const pc = new RTCPeerConnection({ iceServers: await getIceServers() });
            const stream = new MediaStream();
            guestHostPcs.current.set(gid, { pc, stream, pending: [] });
            pc.ontrack = (ev) => {
              if (!stream.getTracks().includes(ev.track)) stream.addTrack(ev.track);
              setGuestStreams((m) => ({ ...m, [gid]: stream }));
              for (const viewerSocket of hostPcs.current.keys()) relayGuestToViewer(gid, stream, viewerSocket);
            };
            pc.onicecandidate = (ev) => ev.candidate && socket.emit("live:signal", { liveId, to: from, kind: "guest", guestId: gid, data: { type: "candidate", candidate: ev.candidate } });
            pc.onconnectionstatechange = () => {
              if (pc.connectionState === "failed") {
                pc.createOffer({ iceRestart: true })
                  .then((o) => pc.setLocalDescription(o))
                  .then(() => socket.emit("live:signal", { liveId, to: from, kind: "guest", guestId: gid, data: { type: "offer", sdp: pc.localDescription } }))
                  .catch(() => {});
              }
            };
            await pc.setRemoteDescription(data.sdp);
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            socket.emit("live:signal", { liveId, to: from, kind: "guest", guestId: gid, data: { type: "answer", sdp: pc.localDescription } });
            for (const c of (guestHostPcs.current.get(gid)?.pending || []).splice(0)) await pc.addIceCandidate(c).catch(() => {});
            return;
          }
          if (st?.liveId === liveId && data.type === "answer") {
            // A viewer answered our guest-relay offer.
            const relay = guestRelays.current.get(`${gid}:${from}`);
            if (!relay) return;
            await relay.pc.setRemoteDescription(data.sdp);
            for (const c of relay.pending.splice(0)) await relay.pc.addIceCandidate(c).catch(() => {});
            return;
          }
          if (st?.liveId === liveId && data.type === "candidate") {
            const e = guestHostPcs.current.get(gid);
            if (e) {
              if (e.pc.remoteDescription) await e.pc.addIceCandidate(data.candidate).catch(() => {});
              else e.pending.push(data.candidate);
              return;
            }
            const relay = guestRelays.current.get(`${gid}:${from}`);
            if (relay) {
              if (relay.pc.remoteDescription) await relay.pc.addIceCandidate(data.candidate).catch(() => {});
              else relay.pending.push(data.candidate);
            }
            return;
          }
          if (w?.liveId === liveId && data.type === "offer") {
            // Viewer: the host is relaying a guest's video (one pc per guest).
            let entry = viewerGuestPcs.current.get(gid);
            if (!entry) {
              const pc = new RTCPeerConnection({ iceServers: await getIceServers() });
              const stream = new MediaStream();
              entry = { pc, stream, pending: [] };
              viewerGuestPcs.current.set(gid, entry);
              pc.ontrack = (ev) => {
                if (!stream.getTracks().includes(ev.track)) stream.addTrack(ev.track);
                setGuestStreams((m) => ({ ...m, [gid]: stream }));
              };
              pc.onicecandidate = (ev) => ev.candidate && socket.emit("live:signal", { liveId, to: from, kind: "guest", guestId: gid, data: { type: "candidate", candidate: ev.candidate } });
              pc.onconnectionstatechange = () => {
                if (pc.connectionState === "failed") {
                  pc.createOffer({ iceRestart: true })
                    .then((o) => pc.setLocalDescription(o))
                    .then(() => socket.emit("live:signal", { liveId, to: from, kind: "guest", guestId: gid, data: { type: "offer", sdp: pc.localDescription } }))
                    .catch(() => {});
                }
              };
            }
            await entry.pc.setRemoteDescription(data.sdp);
            const answer = await entry.pc.createAnswer();
            await entry.pc.setLocalDescription(answer);
            socket.emit("live:signal", { liveId, to: from, kind: "guest", guestId: gid, data: { type: "answer", sdp: pc.localDescription } });
            for (const c of entry.pending.splice(0)) await entry.pc.addIceCandidate(c).catch(() => {});
            return;
          }
          if (w?.liveId === liveId && data.type === "candidate") {
            const v = viewerGuestPcs.current.get(gid);
            if (!v) return;
            if (v.pc.remoteDescription) await v.pc.addIceCandidate(data.candidate).catch(() => {});
            else v.pending.push(data.candidate);
            return;
          }
          // Guest receiving the host's answer / candidate.
          if (guestPubPc.current && data.type === "answer") {
            await guestPubPc.current.pc.setRemoteDescription(data.sdp);
            for (const c of guestPubPc.current.pending.splice(0)) await guestPubPc.current.pc.addIceCandidate(c).catch(() => {});
            return;
          }
          if (guestPubPc.current && data.type === "candidate") {
            const g = guestPubPc.current;
            if (g.pc.remoteDescription) await g.pc.addIceCandidate(data.candidate).catch(() => {});
            else g.pending.push(data.candidate);
          }
          return;
        }

        // Host receiving a viewer's answer / candidate
        const st = studioRef.current;
        if (st?.liveId === liveId) {
          const e = hostPcs.current.get(from);
          if (!e) return;
          if (data.type === "answer") {
            await e.pc.setRemoteDescription(data.sdp);
            for (const c of e.pending.splice(0)) await e.pc.addIceCandidate(c).catch(() => {});
          } else if (data.type === "candidate") {
            if (e.pc.remoteDescription) await e.pc.addIceCandidate(data.candidate).catch(() => {});
            else e.pending.push(data.candidate);
          }
          return;
        }
        // Viewer receiving the host's offer / candidate
        const w = watchingRef.current;
        if (w?.liveId !== liveId) return;
        if (data.type === "offer") {
          if (!viewerPc.current) {
            const pc = new RTCPeerConnection({ iceServers: await getIceServers() });
            const stream = new MediaStream();
            viewerPc.current = { pc, pending: [] };
            pc.ontrack = (ev) => {
              if (!stream.getTracks().includes(ev.track)) stream.addTrack(ev.track);
              setRemoteStream(stream);
              setWatching((cur) => (cur && cur.stage === "joining" ? { ...cur, stage: "watching" } : cur));
            };
            pc.onicecandidate = (ev) => ev.candidate && socket.emit("live:signal", { liveId, to: from, data: { type: "candidate", candidate: ev.candidate } });
            pc.onconnectionstatechange = () => {
              if (pc.connectionState === "failed") setWatching((cur) => (cur ? { ...cur, stage: "error", error: "The connection to this live video dropped." } : cur));
            };
          }
          const { pc } = viewerPc.current;
          await pc.setRemoteDescription(data.sdp);
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          socket.emit("live:signal", { liveId, to: from, data: { type: "answer", sdp: pc.localDescription } });
          for (const c of viewerPc.current.pending.splice(0)) await pc.addIceCandidate(c).catch(() => {});
        } else if (data.type === "candidate") {
          const v = viewerPc.current;
          if (!v) return;
          if (v.pc.remoteDescription) await v.pc.addIceCandidate(data.candidate).catch(() => {});
          else v.pending.push(data.candidate);
        }
      } catch (err) {
        console.warn("live signal error:", err?.message);
      }
    };
    const onComment = ({ liveId, comment }) => {
      if (studioRef.current?.liveId !== liveId && watchingRef.current?.liveId !== liveId) return;
      setComments((c) => [...c.slice(-80), comment]);
    };
    const onJoined = ({ liveId, user: who }) => {
      if (studioRef.current?.liveId !== liveId && watchingRef.current?.liveId !== liveId) return;
      setComments((c) => [...c.slice(-80), { id: `j-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, system: true, text: `${who?.name || "Someone"} joined`, at: Date.now() }]);
    };
    const onViewers = ({ liveId, count }) => {
      if (studioRef.current?.liveId !== liveId && watchingRef.current?.liveId !== liveId) return;
      setViewerCount(count);
    };
    const onReaction = ({ liveId }) => {
      if (studioRef.current?.liveId !== liveId && watchingRef.current?.liveId !== liveId) return;
      addHeart();
    };
    const onEnded = ({ liveId }) => {
      if (watchingRef.current?.liveId !== liveId) return;
      if (viewerPc.current) { try { viewerPc.current.pc.close(); } catch { /* closed */ } viewerPc.current = null; }
      setRemoteStream(null);
      setWatching((cur) => (cur ? { ...cur, stage: "ended" } : cur));
    };
    const inLive = (liveId) => studioRef.current?.liveId === liveId || watchingRef.current?.liveId === liveId;
    const onCommentPinned = ({ liveId, comment }) => {
      if (!inLive(liveId)) return;
      setPinnedId(comment.id);
      setComments((c) => c.map((x) => (x.id === comment.id ? { ...x, pinned: true } : { ...x, pinned: false })));
    };
    const onCommentUnpinned = ({ liveId }) => {
      if (!inLive(liveId)) return;
      setPinnedId(null);
      setComments((c) => c.map((x) => ({ ...x, pinned: false })));
    };
    const onCommentRemoved = ({ liveId, commentId }) => {
      if (!inLive(liveId)) return;
      setComments((c) => c.filter((x) => x.id !== commentId));
      setPinnedId((p) => (p === commentId ? null : p));
    };
    const onKicked = ({ liveId, blocked }) => {
      if (watchingRef.current?.liveId !== liveId) return;
      if (viewerPc.current) { try { viewerPc.current.pc.close(); } catch { /* closed */ } viewerPc.current = null; }
      setRemoteStream(null);
      setWatching({ stage: "error", liveId, error: blocked ? "You were removed from this live video." : "The host ended your connection." });
    };
    const onGuestState = ({ liveId, guests: g }) => {
      if (!inLive(liveId)) return;
      setGuests(g || []);
      // Drop tiles/connections for any guest no longer on stage (host + viewer).
      const ids = new Set((g || []).map((x) => String(x.userId)));
      for (const gid of [...guestHostPcs.current.keys()]) if (!ids.has(String(gid))) dropGuest(gid);
      for (const gid of [...viewerGuestPcs.current.keys()]) if (!ids.has(String(gid))) dropGuest(gid);
    };
    const onGuestJoined = ({ liveId, guest }) => {
      if (studioRef.current?.liveId !== liveId) return;
      setGuests((g) => [...g.filter((x) => x.userId !== guest.userId), { userId: guest.userId, name: guest.name, profilePicUrl: guest.profilePicUrl }]);
    };
    // Tear down one guest's host-side receive pc, its per-viewer relays, and its tile.
    const dropGuest = (gid) => {
      const h = guestHostPcs.current.get(gid);
      if (h) { try { h.pc.close(); } catch { /* closed */ } guestHostPcs.current.delete(gid); }
      for (const [key, r] of guestRelays.current.entries()) {
        if (key.startsWith(`${gid}:`)) { try { r.pc.close(); } catch { /* closed */ } guestRelays.current.delete(key); }
      }
      const v = viewerGuestPcs.current.get(gid);
      if (v) { try { v.pc.close(); } catch { /* closed */ } viewerGuestPcs.current.delete(gid); }
      setGuestStreams((m) => { if (!(gid in m)) return m; const n = { ...m }; delete n[gid]; return n; });
    };
    const closeGuestMedia = () => {
      for (const { pc } of guestHostPcs.current.values()) { try { pc.close(); } catch { /* closed */ } }
      guestHostPcs.current.clear();
      for (const { pc } of guestRelays.current.values()) { try { pc.close(); } catch { /* closed */ } }
      guestRelays.current.clear();
      for (const { pc } of viewerGuestPcs.current.values()) { try { pc.close(); } catch { /* closed */ } }
      viewerGuestPcs.current.clear();
      setGuestStreams({});
    };
    const onGuestLeft = ({ liveId, userId }) => {
      if (studioRef.current?.liveId !== liveId) return;
      if (userId) {
        setGuests((g) => g.filter((x) => String(x.userId) !== String(userId)));
        dropGuest(String(userId));
      } else {
        setGuests((g) => g.slice(1));
        closeGuestMedia();
      }
    };
    const onGuestRemoved = ({ liveId }) => {
      if (watchingRef.current?.liveId === liveId) {
        toast("You left the speaker position");
        socketRef.current?.emit("live:guest-leave", { liveId });
        setWatching((cur) => (cur ? { ...cur, asGuest: false } : cur));
      }
      setGuestStreams({});
      if (guestPubPc.current) { try { guestPubPc.current.pc.close(); } catch { /* closed */ } guestPubPc.current = null; }
    };
    const onGuestInvite = (inv) => { setGuestInvite(inv); };
    const onGuestInviteCancelled = ({ liveId }) => { setGuestInvite((cur) => (cur?.liveId === liveId ? null : cur)); };
    const onCommentRestricted = () => { setRestricted(true); toast("The host muted your comments"); };
    const onCommentRestored = () => { setRestricted(false); toast("You can comment again"); };

    socket.on("live:viewer-joined", onViewerJoined);
    socket.on("live:viewer-left", onViewerLeft);
    socket.on("live:signal", onSignal);
    socket.on("live:comment", onComment);
    socket.on("live:viewers", onViewers);
    socket.on("live:joined", onJoined);
    socket.on("live:reaction", onReaction);
    socket.on("live:ended", onEnded);
    socket.on("live:comment-pinned", onCommentPinned);
    socket.on("live:comment-unpinned", onCommentUnpinned);
    socket.on("live:comment-removed", onCommentRemoved);
    socket.on("live:kicked", onKicked);
    socket.on("live:guest-state", onGuestState);
    socket.on("live:guest-joined", onGuestJoined);
    socket.on("live:guest-left", onGuestLeft);
    socket.on("live:guest-removed", onGuestRemoved);
    socket.on("live:guest-invite", onGuestInvite);
    socket.on("live:guest-invite-cancelled", onGuestInviteCancelled);
    socket.on("live:comment-restricted", onCommentRestricted);
    socket.on("live:comment-restored", onCommentRestored);
    return () => {
      socket.off("live:viewer-joined", onViewerJoined);
      socket.off("live:viewer-left", onViewerLeft);
      socket.off("live:signal", onSignal);
      socket.off("live:comment", onComment);
      socket.off("live:viewers", onViewers);
      socket.off("live:joined", onJoined);
      socket.off("live:reaction", onReaction);
      socket.off("live:ended", onEnded);
      socket.off("live:comment-pinned", onCommentPinned);
      socket.off("live:comment-unpinned", onCommentUnpinned);
      socket.off("live:comment-removed", onCommentRemoved);
      socket.off("live:kicked", onKicked);
      socket.off("live:guest-state", onGuestState);
      socket.off("live:guest-joined", onGuestJoined);
      socket.off("live:guest-left", onGuestLeft);
      socket.off("live:guest-removed", onGuestRemoved);
      socket.off("live:guest-invite", onGuestInvite);
      socket.off("live:guest-invite-cancelled", onGuestInviteCancelled);
      socket.off("live:comment-restricted", onCommentRestricted);
      socket.off("live:comment-restored", onCommentRestored);
    };
  }, [socket]);

  // A host whose socket drops is ended by the server; tell them.
  useEffect(() => {
    if (connected === false && studioRef.current?.stage === "live") {
      toast.error("You lost connection, so your live video ended.");
      closeHostPcs();
      stopHostMedia();
      setStudio(null);
      releaseSession({ kind: "host" });
    }
  }, [connected]);

  // ── Viewer ─────────────────────────────────────────────────────────
  const closeViewer = () => {
    if (viewerPc.current) { try { viewerPc.current.pc.close(); } catch { /* closed */ } viewerPc.current = null; }
    setRemoteStream(null);
  };

  const watch = useCallback((liveId) => {
    if (studioRef.current) return toast.error("End your own live video first.");
    const s = socketRef.current;
    if (!s?.connected) return toast.error("You're offline. Check your connection.");
    // Moving between live videos is fine; a call or a broadcast is not.
    const mineHere = heldHere();
    if (mineHere && mineHere.kind !== "watch") {
      return toast.error(`Leave your ${SESSION_LABELS[mineHere.kind] || "session"} first.`);
    }
    const otherTab = heldElsewhere();
    if (otherTab) {
      const preview = lives.find((l) => l.liveId === liveId);
      raiseConflict({
        holder: otherTab,
        attempt: { kind: "watch", id: liveId, label: preview?.title || "Live video" },
      });
      return;
    }
    closeViewer();
    setComments([]);
    setHearts([]);
    const preview = lives.find((l) => l.liveId === liveId);
    setWatching({ stage: "joining", liveId, live: preview || null });
    holdSession(
      { kind: "watch", id: liveId, label: preview?.title || "Live video" },
      () => stopWatchingRef.current?.()
    );
    s.emit("live:join", { liveId }, (res) => {
      if (!res?.ok) {
        setWatching({ stage: "error", liveId, live: preview || null, error: res?.error || "Couldn't open this live video." });
        return;
      }
      setComments(res.comments || []);
      setPinnedId(res.pinnedId || null);
      setRestricted(!!res.restricted);
      setGuests(res.guests || []);
      setGuestStreams({});
      setViewerCount(res.live?.viewers || 1);
      setWatching((cur) => (cur?.liveId === liveId ? { ...cur, live: res.live } : cur));
      // If the host's video hasn't arrived in 12s, say so.
      setTimeout(() => {
        setWatching((cur) => (cur?.liveId === liveId && cur.stage === "joining" ? { ...cur, stage: "error", error: "Couldn't connect to this live video." } : cur));
      }, 12000);
    });
  }, [lives]);

  const stopWatching = useCallback(() => {
    const w = watchingRef.current;
    if (w?.liveId) socketRef.current?.emit("live:leave", { liveId: w.liveId });
    for (const { pc } of viewerGuestPcs.current.values()) { try { pc.close(); } catch { /* closed */ } }
    viewerGuestPcs.current.clear();
    if (guestPubPc.current) { try { guestPubPc.current.pc.close(); } catch { /* closed */ } guestPubPc.current = null; }
    closeViewer();
    setWatching(null);
    setComments([]);
    setPinnedId(null);
    setRestricted(false);
    setGuests([]);
    setGuestStreams({});
    releaseSession({ kind: "watch" });
  }, []);
  stopWatchingRef.current = stopWatching;

  const sendComment = useCallback((text) => {
    const id = studioRef.current?.liveId || watchingRef.current?.liveId;
    if (id && text.trim()) socketRef.current?.emit("live:comment", { liveId: id, text });
  }, []);

  const sendHeart = useCallback(() => {
    const id = watchingRef.current?.liveId;
    if (id) socketRef.current?.emit("live:react", { liveId: id });
  }, []);

  // Host moderation + guest management (server enforces host-only).
  const hostAction = useCallback((action, extra = {}) => {
    const id = studioRef.current?.liveId;
    if (id) socketRef.current?.emit(`live:${action}`, { liveId: id, ...extra });
  }, []);
  const pinComment = useCallback((commentId) => hostAction("pin", { commentId }), [hostAction]);
  const unpinComment = useCallback(() => hostAction("unpin"), [hostAction]);
  const removeComment = useCallback((commentId) => hostAction("remove-comment", { commentId }), [hostAction]);
  const restrictViewer = useCallback((userId) => hostAction("restrict", { userId }), [hostAction]);
  const restoreViewer = useCallback((userId) => hostAction("restore", { userId }), [hostAction]);
  const kickViewer = useCallback((userId, block) => hostAction("kick", { userId, block: !!block }), [hostAction]);
  const inviteGuest = useCallback((userId) => hostAction("invite-guest", { userId }), [hostAction]);
  const removeGuest = useCallback((userId) => hostAction("remove-guest", { userId }), [hostAction]);

  // Viewer accepts a guest invite → publish camera/mic to the host.
  const acceptGuest = useCallback(async () => {
    const inv = guestInvite;
    if (!inv?.hostSocket) return;
    const s = socketRef.current;
    const liveId = inv.liveId;
    setGuestInvite(null);
    s?.emit("live:guest-accept", { liveId });
    try {
      const st = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      const pc = new RTCPeerConnection({ iceServers: await getIceServers() });
      const pending = [];
      const gid = user?._id || user?.id;
      guestPubPc.current = { pc, pending, stream: st, guestId: gid };
      st.getTracks().forEach((t) => pc.addTrack(t, st));
      pc.onicecandidate = (e) => e.candidate && s.emit("live:signal", { liveId, to: inv.hostSocket, kind: "guest", guestId: gid, data: { type: "candidate", candidate: e.candidate } });
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      s.emit("live:signal", { liveId, to: inv.hostSocket, kind: "guest", guestId: gid, data: { type: "offer", sdp: pc.localDescription } });
      setWatching((cur) => (cur ? { ...cur, asGuest: true } : cur));
    } catch {
      toast.error("Couldn't start your camera for the guest position.");
      s?.emit("live:guest-reject", { liveId });
    }
  }, [guestInvite, user]);
  const rejectGuest = useCallback(() => {
    const inv = guestInvite;
    if (inv) socketRef.current?.emit("live:guest-reject", { liveId: inv.liveId });
    setGuestInvite(null);
  }, [guestInvite]);
  const leaveGuest = useCallback(() => {
    const id = watchingRef.current?.liveId;
    if (id) socketRef.current?.emit("live:guest-leave", { liveId: id });
    if (guestPubPc.current) { try { guestPubPc.current.pc.close(); } catch { /* closed */ } guestPubPc.current = null; }
    setWatching((cur) => (cur ? { ...cur, asGuest: false } : cur));
  }, []);

  // Signed out / tab closed → end everything.
  useEffect(() => {
    if (!user) {
      if (studioRef.current) endLive();
      if (watchingRef.current) stopWatching();
    }
  }, [user, endLive, stopWatching]);
  useEffect(() => {
    const onHide = () => {
      const st = studioRef.current;
      if (st?.liveId) socketRef.current?.emit("live:end", { liveId: st.liveId });
    };
    window.addEventListener("pagehide", onHide);
    return () => window.removeEventListener("pagehide", onHide);
  }, []);

  const value = useMemo(
    () => ({
      lives, refreshList,
      studio, hostStream, micOn, openStudio, goLive, endLive, toggleHostMic, flipCamera, setStudio,
      watching, remoteStream, watch, stopWatching,
      comments, viewerCount, hearts, sendComment, sendHeart, audience,
      pinnedId, restricted, guests, guestStreams, guestInvite,
      pinComment, unpinComment, removeComment, restrictViewer, restoreViewer, kickViewer,
      inviteGuest, removeGuest, acceptGuest, rejectGuest, leaveGuest,
    }),
    [lives, refreshList, studio, hostStream, micOn, openStudio, goLive, endLive, toggleHostMic, flipCamera,
      watching, remoteStream, watch, stopWatching, comments, viewerCount, hearts, sendComment, sendHeart, audience,
      pinnedId, restricted, guests, guestStreams, guestInvite,
      pinComment, unpinComment, removeComment, restrictViewer, restoreViewer, kickViewer,
      inviteGuest, removeGuest, acceptGuest, rejectGuest, leaveGuest]
  );
  return <LiveContext.Provider value={value}>{children}</LiveContext.Provider>;
}
