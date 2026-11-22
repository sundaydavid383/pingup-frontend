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

  const hostStreamRef = useRef(null);
  const hostPcs = useRef(new Map()); // viewer socketId -> { pc, pending: [] }
  const viewerPc = useRef(null); // { pc, pending: [] }
  const studioRef = useRef(null);
  const watchingRef = useRef(null);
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
    prefetchIceServers();
    setComments([]);
    setViewerCount(0);
    setStudio({ stage: "setup" });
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
      setStudio({ stage: "live", liveId: res.liveId, startedAt: Date.now(), title: res.live?.title, audience: res.live?.audience });
    });
  }, []);

  const endLive = useCallback(() => {
    const st = studioRef.current;
    if (st?.liveId) socketRef.current?.emit("live:end", { liveId: st.liveId });
    closeHostPcs();
    stopHostMedia();
    setStudio(null);
    setComments([]);
    setAudience([]);
  }, []);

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
    };
    const onViewerLeft = ({ socketId }) => {
      setAudience((a) => a.filter((x) => x.socketId !== socketId));
      const e = hostPcs.current.get(socketId);
      if (e) { try { e.pc.close(); } catch { /* closed */ } hostPcs.current.delete(socketId); }
    };
    const onSignal = async ({ liveId, from, data }) => {
      try {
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
    socket.on("live:viewer-joined", onViewerJoined);
    socket.on("live:viewer-left", onViewerLeft);
    socket.on("live:signal", onSignal);
    socket.on("live:comment", onComment);
    socket.on("live:viewers", onViewers);
    socket.on("live:joined", onJoined);
    socket.on("live:reaction", onReaction);
    socket.on("live:ended", onEnded);
    return () => {
      socket.off("live:viewer-joined", onViewerJoined);
      socket.off("live:viewer-left", onViewerLeft);
      socket.off("live:signal", onSignal);
      socket.off("live:comment", onComment);
      socket.off("live:viewers", onViewers);
      socket.off("live:joined", onJoined);
      socket.off("live:reaction", onReaction);
      socket.off("live:ended", onEnded);
    };
  }, [socket]);

  // A host whose socket drops is ended by the server; tell them.
  useEffect(() => {
    if (connected === false && studioRef.current?.stage === "live") {
      toast.error("You lost connection, so your live video ended.");
      closeHostPcs();
      stopHostMedia();
      setStudio(null);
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
    closeViewer();
    setComments([]);
    setHearts([]);
    const preview = lives.find((l) => l.liveId === liveId);
    setWatching({ stage: "joining", liveId, live: preview || null });
    s.emit("live:join", { liveId }, (res) => {
      if (!res?.ok) {
        setWatching({ stage: "error", liveId, live: preview || null, error: res?.error || "Couldn't open this live video." });
        return;
      }
      setComments(res.comments || []);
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
    closeViewer();
    setWatching(null);
    setComments([]);
  }, []);

  const sendComment = useCallback((text) => {
    const id = studioRef.current?.liveId || watchingRef.current?.liveId;
    if (id && text.trim()) socketRef.current?.emit("live:comment", { liveId: id, text });
  }, []);

  const sendHeart = useCallback(() => {
    const id = watchingRef.current?.liveId;
    if (id) socketRef.current?.emit("live:react", { liveId: id });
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
    }),
    [lives, refreshList, studio, hostStream, micOn, openStudio, goLive, endLive, toggleHostMic, flipCamera,
      watching, remoteStream, watch, stopWatching, comments, viewerCount, hearts, sendComment, sendHeart, audience]
  );
  return <LiveContext.Provider value={value}>{children}</LiveContext.Provider>;
}
