import { useRef, useState, useCallback, useEffect } from "react";
import { getIceServers } from "../utils/iceServers";
import { classifyMediaError, mediaGuidance } from "../utils/mediaPermissions";

/**
 * useWebRTC — one RTCPeerConnection per call, everything ref-based so callbacks
 * registered on the socket never see stale state.
 *
 *   prepareMedia(callType)           get mic/camera (call early: on dial / accept)
 *   start({ callId, asInitiator })   create the peer connection; initiator sends the offer
 *   handleOffer / handleAnswer / handleIceCandidate   signalling input
 *   restartIce()                     initiator renegotiates after a network change
 *   cleanup()                        stop tracks + close the connection
 */
const useWebRTC = ({ socket, onRemoteStream, onConnectionState, onError }) => {
  const pcRef = useRef(null);
  const localStreamRef = useRef(null);
  const remoteStreamRef = useRef(null);
  const callIdRef = useRef(null);
  const isInitiatorRef = useRef(false);
  const pendingCandidatesRef = useRef([]);
  const pendingOfferRef = useRef(null);
  const mediaPromiseRef = useRef(null);
  const socketRef = useRef(socket);
  const cbRef = useRef({ onRemoteStream, onConnectionState, onError });

  const [localStream, setLocalStream] = useState(null);
  const [remoteStream, setRemoteStream] = useState(null);
  const [connectionState, setConnectionState] = useState("new");

  useEffect(() => { socketRef.current = socket; }, [socket]);
  useEffect(() => { cbRef.current = { onRemoteStream, onConnectionState, onError }; }, [onRemoteStream, onConnectionState, onError]);

  const emit = (event, payload) => socketRef.current?.emit(event, { callId: callIdRef.current, ...payload });

  // ─── Media ──────────────────────────────────────────────────────────────────
  const prepareMedia = useCallback((callType = "audio") => {
    if (localStreamRef.current) return Promise.resolve(localStreamRef.current);
    if (mediaPromiseRef.current) return mediaPromiseRef.current;

    const audio = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
    const video = { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user", frameRate: { ideal: 30, max: 30 } };

    mediaPromiseRef.current = (async () => {
      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia(callType === "video" ? { audio, video } : { audio, video: false });
      } catch (err) {
        // No camera / camera busy → keep the call going with audio only.
        if (callType === "video" && err.name !== "NotAllowedError") {
          stream = await navigator.mediaDevices.getUserMedia({ audio, video: false });
        } else {
          throw err;
        }
      }
      localStreamRef.current = stream;
      setLocalStream(stream);
      return stream;
    })().catch((err) => {
      mediaPromiseRef.current = null;
      // Hand the caller a reason, not just a sentence: the UI turns it into
      // the actual unblocking steps for this browser.
      const needsVideo = callType === "video";
      const reason = classifyMediaError(err, { needsVideo });
      cbRef.current.onError?.({
        code: "MEDIA",
        reason,
        video: needsVideo,
        message: mediaGuidance(reason, { video: needsVideo }).title,
      });
      throw err;
    });
    return mediaPromiseRef.current;
  }, []);

  // ─── Peer connection ────────────────────────────────────────────────────────
  const flushCandidates = async () => {
    const pc = pcRef.current;
    if (!pc?.remoteDescription) return;
    const queued = pendingCandidatesRef.current.splice(0);
    for (const c of queued) {
      try { await pc.addIceCandidate(new RTCIceCandidate(c)); } catch { /* stale candidate */ }
    }
  };

  const createOffer = async ({ iceRestart = false } = {}) => {
    const pc = pcRef.current;
    if (!pc) return;
    const offer = await pc.createOffer({ iceRestart });
    await pc.setLocalDescription(offer);
    emit("webrtcOffer", { sdp: pc.localDescription.sdp });
  };

  const answerOffer = async (sdp) => {
    const pc = pcRef.current;
    if (pc.signalingState !== "stable") {
      // Glare/duplicate: roll back our own pending offer if we have one.
      try { await pc.setLocalDescription({ type: "rollback" }); } catch { return; }
    }
    await pc.setRemoteDescription({ type: "offer", sdp });
    await flushCandidates();
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    emit("webrtcAnswer", { sdp: pc.localDescription.sdp });
  };

  const start = useCallback(async ({ callId, asInitiator }) => {
    if (pcRef.current) return;
    callIdRef.current = callId;
    isInitiatorRef.current = asInitiator;

    const [stream, iceServers] = await Promise.all([localStreamRef.current || mediaPromiseRef.current, getIceServers()]);
    if (callIdRef.current !== callId) return; // call ended while we waited

    const pc = new RTCPeerConnection({ iceServers, bundlePolicy: "max-bundle", rtcpMuxPolicy: "require" });
    pcRef.current = pc;
    stream?.getTracks().forEach((t) => pc.addTrack(t, stream));

    pc.ontrack = (e) => {
      const remote = remoteStreamRef.current || new MediaStream();
      if (!remote.getTracks().includes(e.track)) remote.addTrack(e.track);
      remoteStreamRef.current = remote;
      const fresh = new MediaStream(remote.getTracks());
      setRemoteStream(fresh);
      cbRef.current.onRemoteStream?.(fresh);
    };
    pc.onicecandidate = (e) => {
      if (e.candidate) emit("webrtcIceCandidate", { candidate: e.candidate.toJSON() });
    };
    pc.onconnectionstatechange = () => {
      setConnectionState(pc.connectionState);
      cbRef.current.onConnectionState?.(pc.connectionState);
    };

    if (asInitiator) {
      await createOffer();
    } else if (pendingOfferRef.current) {
      const sdp = pendingOfferRef.current;
      pendingOfferRef.current = null;
      await answerOffer(sdp);
    }
  }, []);

  const handleOffer = useCallback(async (sdp) => {
    if (!pcRef.current) {
      pendingOfferRef.current = sdp; // arrived before we finished accepting
      return;
    }
    try {
      await answerOffer(sdp);
    } catch (err) {
      console.warn("handleOffer:", err.message);
    }
  }, []);

  const handleAnswer = useCallback(async (sdp) => {
    const pc = pcRef.current;
    if (!pc || pc.signalingState !== "have-local-offer") return;
    try {
      await pc.setRemoteDescription({ type: "answer", sdp });
      await flushCandidates();
    } catch (err) {
      console.warn("handleAnswer:", err.message);
    }
  }, []);

  const handleIceCandidate = useCallback(async (candidate) => {
    if (!candidate) return;
    const pc = pcRef.current;
    if (!pc || !pc.remoteDescription) {
      pendingCandidatesRef.current.push(candidate);
      return;
    }
    try { await pc.addIceCandidate(new RTCIceCandidate(candidate)); } catch { /* ignore */ }
  }, []);

  const restartIce = useCallback(async () => {
    const pc = pcRef.current;
    if (!pc || !isInitiatorRef.current || pc.signalingState !== "stable") return;
    try { await createOffer({ iceRestart: true }); } catch (err) { console.warn("ICE restart failed:", err.message); }
  }, []);

  const setAudioEnabled = useCallback((on) => {
    localStreamRef.current?.getAudioTracks().forEach((t) => { t.enabled = on; });
  }, []);
  const setVideoEnabled = useCallback((on) => {
    localStreamRef.current?.getVideoTracks().forEach((t) => { t.enabled = on; });
  }, []);

  const cleanup = useCallback(() => {
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    const pc = pcRef.current;
    if (pc) {
      pc.ontrack = pc.onicecandidate = pc.onconnectionstatechange = null;
      try { pc.close(); } catch { /* already closed */ }
    }
    pcRef.current = null;
    localStreamRef.current = null;
    remoteStreamRef.current = null;
    mediaPromiseRef.current = null;
    pendingCandidatesRef.current = [];
    pendingOfferRef.current = null;
    callIdRef.current = null;
    setLocalStream(null);
    setRemoteStream(null);
    setConnectionState("closed");
  }, []);

  useEffect(() => cleanup, [cleanup]);

  return {
    localStream,
    remoteStream,
    connectionState,
    prepareMedia,
    start,
    handleOffer,
    handleAnswer,
    handleIceCandidate,
    restartIce,
    setAudioEnabled,
    setVideoEnabled,
    cleanup,
    localStreamRef,
    currentCallId: () => callIdRef.current,
  };
};

export default useWebRTC;
