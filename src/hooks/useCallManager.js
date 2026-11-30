import { useEffect, useCallback, useRef, useContext } from "react";
import { CallContext } from "../context/CallContext";
import { startRingtone, stopRingtone, primeAudioOnGesture } from "../utils/ringtone";
import { prefetchIceServers } from "../utils/iceServers";
import { postToServiceWorker } from "../utils/push";
import {
  SESSION_LABELS,
  heldElsewhere,
  heldHere,
  holdSession,
  raiseConflict,
  releaseSession,
} from "../utils/liveSessionLock";

const REJECT_MESSAGES = {
  offline: "They’re offline and can’t get call alerts right now",
  busy: "They’re on another call",
  declined: "Call declined",
  timeout: "No answer",
  unavailable: "This person can’t be reached",
  rate_limited: "Too many calls — wait a minute and try again",
  invalid: "Couldn’t place this call",
};
const CLIENT_RING_TIMEOUT_MS = 50_000; // server times out at 40s; this is a safety net
const DISCONNECT_GRACE_MS = 8_000;
const FAILED_GRACE_MS = 12_000;

/**
 * useCallManager — the call signalling layer. The server owns the call
 * lifecycle; this hook mirrors it into CallContext and drives useWebRTC.
 */
const useCallManager = ({ socket, user, webrtcManager }) => {
  const ctx = useContext(CallContext);
  const ctxRef = useRef(ctx);
  const rtcRef = useRef(webrtcManager);
  const socketRef = useRef(socket);
  const userRef = useRef(user);
  const timersRef = useRef({});
  // The last dial, so "I've allowed it — try again" can place it again.
  const lastAttemptRef = useRef(null);
  // How the cross-tab lock ends a call held by this tab (endCall is below).
  const endCallRef = useRef(null);
  ctxRef.current = ctx;
  rtcRef.current = webrtcManager;
  socketRef.current = socket;
  userRef.current = user;

  const call = () => ctxRef.current?.currentCallRef?.current;
  const isCurrent = (callId) => call()?.callId === callId;
  const clearTimer = (name) => { clearTimeout(timersRef.current[name]); delete timersRef.current[name]; };
  const clearAllTimers = () => Object.keys(timersRef.current).forEach(clearTimer);

  useEffect(() => { primeAudioOnGesture(); }, []);
  useEffect(() => { if (user?._id) prefetchIceServers(); }, [user?._id]);

  /** Tear down media and reset state, optionally keeping a status line visible. */
  const finish = useCallback((message, { failed = false } = {}) => {
    stopRingtone();
    clearAllTimers();
    rtcRef.current?.cleanup();
    releaseSession({ kind: "call" }); // every call ends through here
    const c = ctxRef.current;
    if (!c) return;
    if (message) {
      c.setCallStatusMessage(message);
      if (failed) c.setError(message);
      else c.rejectCall("ended");
      timersRef.current.clear = setTimeout(() => c.clearCall(), 2500);
    } else {
      c.endCall();
      c.setCallStatusMessage(null);
    }
  }, []);

  // ─── Outgoing ────────────────────────────────────────────────────────────────
  const initiateCall = useCallback((receiverId, receiverName, callType = "video", receiverImage = null) => {
    const s = socketRef.current;
    const c = ctxRef.current;
    if (!s?.connected || !userRef.current) {
      c?.setCallError("You’re offline — reconnecting…");
      setTimeout(() => c?.setCallError(null), 3000);
      return null;
    }
    // Already live in *this* tab — a group call or a broadcast holding the
    // camera. Switching tabs isn't the answer here; leaving that is.
    const mine = heldHere();
    if (mine && mine.kind !== "call") {
      c.setCallError(`Leave your ${SESSION_LABELS[mine.kind] || "session"} first`);
      setTimeout(() => c.setCallError(null), 3500);
      return null;
    }
    // One live session per person across every tab: dialling from a second
    // tab while the first is in a call or a meeting would open a second
    // camera and leave two of you in the room.
    const otherTab = heldElsewhere();
    if (otherTab) {
      raiseConflict({
        holder: otherTab,
        attempt: { kind: "call", id: receiverId, label: receiverName, video: callType === "video" },
      });
      return null;
    }
    clearTimer("clear");
    c.setMediaIssue?.(null);
    const callId = c.initiateCall(receiverId, receiverName, callType, receiverImage);
    if (!callId) return null;
    holdSession({ kind: "call", id: callId, label: receiverName }, () => endCallRef.current?.());

    // Ask for mic/camera now (we're inside the click), in parallel with ringing.
    // If the browser refuses, stop the call and walk the person through
    // unblocking it rather than flashing a toast they can't act on.
    rtcRef.current.prepareMedia(callType).catch(() => {
      if (!isCurrent(callId)) return;
      s.emit("callEnded", { callId });
      ctxRef.current?.clearCall();
      ctxRef.current?.setCallStatusMessage(null);
      stopRingtone();
      clearAllTimers();
      rtcRef.current?.cleanup();
      releaseSession({ kind: "call" }); // this path never reaches finish()
      lastAttemptRef.current = { receiverId, receiverName, callType, receiverImage };
    });

    s.emit("callInitiated", { callId, receiverId, callType, timestamp: new Date().toISOString() });
    timersRef.current.ring = setTimeout(() => {
      if (isCurrent(callId) && call().status !== ctxRef.current.CALL_STATES.CONNECTED) {
        s.emit("callEnded", { callId });
        finish(REJECT_MESSAGES.timeout);
      }
    }, CLIENT_RING_TIMEOUT_MS);
    return callId;
  }, [finish]);

  // ─── Incoming: accept / reject ──────────────────────────────────────────────
  const acceptCall = useCallback(async () => {
    const c = call();
    const s = socketRef.current;
    if (!c || c.direction !== "incoming" || !s) return;
    const { callId, type } = c;

    const mine = heldHere();
    if (mine && mine.kind !== "call") {
      ctxRef.current.setCallError(`Leave your ${SESSION_LABELS[mine.kind] || "session"} to answer`);
      setTimeout(() => ctxRef.current?.setCallError(null), 3500);
      return;
    }
    // The ring arrives in every tab this person has open. Answering in one
    // while another is already live is the same clash as dialling.
    const otherTab = heldElsewhere();
    if (otherTab && otherTab.id !== callId) {
      raiseConflict({
        holder: otherTab,
        attempt: { kind: "answer", id: callId, label: c.initiatorName || "this call" },
      });
      return;
    }
    holdSession({ kind: "call", id: callId, label: c.initiatorName }, () => endCallRef.current?.());

    stopRingtone();
    clearTimer("ring");
    postToServiceWorker({ type: "CLEAR_CALL_NOTIFICATION", callId });
    ctxRef.current.acceptCall();
    ctxRef.current.setCallStatusMessage("Connecting…");

    // Tell the server first (the caller starts its offer immediately); the
    // offer is buffered by useWebRTC if it lands before our media is ready.
    s.emit("callAccepted", { callId, timestamp: new Date().toISOString() });
    try {
      await rtcRef.current.prepareMedia(type);
      if (!isCurrent(callId)) return;
      await rtcRef.current.start({ callId, asInitiator: false });
    } catch {
      // The permission guide is already on screen (CallContainer reacts to the
      // MEDIA error); just take the call down cleanly.
      if (isCurrent(callId)) {
        s.emit("callEnded", { callId });
        ctxRef.current.clearCall();
        ctxRef.current.setCallStatusMessage(null);
        clearAllTimers();
        rtcRef.current?.cleanup();
        releaseSession({ kind: "call" }); // ditto
      }
    }
  }, [finish]);

  const rejectCall = useCallback((reason = "declined") => {
    const c = call();
    if (!c) return;
    socketRef.current?.emit("callRejected", { callId: c.callId, reason });
    postToServiceWorker({ type: "CLEAR_CALL_NOTIFICATION", callId: c.callId });
    stopRingtone();
    clearAllTimers();
    ctxRef.current.clearCall();
    ctxRef.current.setCallStatusMessage(null);
    releaseSession({ kind: "call" });
  }, []);

  const endCall = useCallback(() => {
    const c = call();
    if (!c) return;
    socketRef.current?.emit("callEnded", { callId: c.callId, timestamp: new Date().toISOString() });
    finish(null);
  }, [finish]);
  endCallRef.current = endCall;

  // ─── Connection health → UI ─────────────────────────────────────────────────
  const onConnectionState = useCallback((state) => {
    const c = call();
    if (!c) return;
    if (state === "connected") {
      clearTimer("disconnected");
      clearTimer("failed");
      ctxRef.current.setCallConnected();
    } else if (state === "disconnected") {
      ctxRef.current.setCallStatusMessage("Reconnecting…");
      timersRef.current.disconnected = setTimeout(() => rtcRef.current?.restartIce(), DISCONNECT_GRACE_MS / 2);
    } else if (state === "failed") {
      ctxRef.current.setCallStatusMessage("Reconnecting…");
      rtcRef.current?.restartIce();
      timersRef.current.failed = setTimeout(() => {
        if (!isCurrent(c.callId)) return;
        socketRef.current?.emit("callEnded", { callId: c.callId });
        finish("Connection lost", { failed: true });
      }, FAILED_GRACE_MS);
    }
  }, [finish]);

  // ─── Socket events ──────────────────────────────────────────────────────────
  useEffect(() => {
    if (!socket) return;
    const S = () => ctxRef.current.CALL_STATES;

    const onIncoming = (data) => {
      const c = ctxRef.current;
      const existing = call();
      if (existing?.callId === data.callId) return; // re-delivery after reconnect
      if (c.hasActiveCall()) {
        socket.emit("callRejected", { callId: data.callId, reason: "busy" });
        return;
      }
      clearTimer("clear");
      c.handleIncomingCall({
        callId: data.callId,
        type: data.callType,
        initiatorId: data.initiatorId,
        initiatorName: data.initiatorName,
        initiatorImage: data.initiatorImage,
        receiverId: userRef.current?._id,
        expiresAt: data.expiresAt,
      });
      c.setCallStatusMessage(`Incoming ${data.callType} call`);

      if (sessionStorage.getItem("autoAcceptCall") === data.callId) {
        sessionStorage.removeItem("autoAcceptCall");
        setTimeout(() => acceptCall(), 0); // answered from the notification
        return;
      }
      startRingtone("incoming");
      const msLeft = data.expiresAt ? Date.parse(data.expiresAt) - Date.now() : 40_000;
      timersRef.current.ring = setTimeout(() => {
        if (isCurrent(data.callId) && call().status === S().RINGING) rejectCall("missed");
      }, Math.max(msLeft, 1000) + 2000);
    };

    const onRinging = ({ callId, receiverOnline }) => {
      if (!isCurrent(callId)) return;
      ctxRef.current.setCallRinging();
      ctxRef.current.setCallStatusMessage(receiverOnline ? "Ringing…" : "Ringing their devices…");
      startRingtone("outgoing");
    };

    const onAccepted = async ({ callId }) => {
      const c = call();
      if (!c || c.callId !== callId || c.direction !== "outgoing") return;
      stopRingtone();
      clearTimer("ring");
      ctxRef.current.setCallConnecting();
      ctxRef.current.setCallStatusMessage("Connecting…");
      try {
        await rtcRef.current.prepareMedia(c.type);
        if (!isCurrent(callId)) return;
        await rtcRef.current.start({ callId, asInitiator: true });
      } catch {
        if (isCurrent(callId)) {
          socket.emit("callEnded", { callId });
          finish("Couldn’t start the call", { failed: true });
        }
      }
    };

    const onRejected = ({ callId, reason }) => {
      if (!isCurrent(callId)) return;
      finish(REJECT_MESSAGES[reason] || "Call ended");
    };

    const onCancelled = ({ callId, reason }) => {
      const c = call();
      if (!c || c.callId !== callId) return;
      stopRingtone();
      clearAllTimers();
      rtcRef.current?.cleanup();
      releaseSession({ kind: "call" });
      ctxRef.current.clearCall();
      ctxRef.current.setCallStatusMessage(
        reason === "answered_elsewhere" ? null : `Missed call from ${c.initiatorName || "someone"}`
      );
      if (reason !== "answered_elsewhere") setTimeout(() => ctxRef.current.setCallStatusMessage(null), 4000);
    };

    const onEnded = ({ callId, reason }) => {
      if (!isCurrent(callId)) return;
      finish(reason === "disconnected" ? "Call dropped — they lost connection" : "Call ended");
    };

    const onOffer = ({ callId, sdp }) => { if (isCurrent(callId)) rtcRef.current?.handleOffer(sdp); };
    const onAnswer = ({ callId, sdp }) => { if (isCurrent(callId)) rtcRef.current?.handleAnswer(sdp); };
    const onIce = ({ callId, candidate }) => { if (isCurrent(callId)) rtcRef.current?.handleIceCandidate(candidate); };
    const onResumed = ({ callId }) => { if (isCurrent(callId)) rtcRef.current?.restartIce(); };

    const handlers = {
      incomingCall: onIncoming,
      callRinging: onRinging,
      callAcceptedAck: onAccepted,
      callRejectedAck: onRejected,
      callCancelled: onCancelled,
      callEndedAck: onEnded,
      callResumed: onResumed,
      webrtcOffer: onOffer,
      webrtcAnswer: onAnswer,
      webrtcIceCandidate: onIce,
    };
    Object.entries(handlers).forEach(([e, h]) => socket.on(e, h));
    return () => Object.entries(handlers).forEach(([e, h]) => socket.off(e, h));
  }, [socket, acceptCall, rejectCall, finish]);

  /* Answered from the device notification while this window was already
     ringing: the socket won't re-send a call we already hold, so take the
     instruction directly. */
  useEffect(() => {
    const onAnswerRequest = (e) => {
      const id = e.detail?.callId;
      const c = call();
      if (!id || !c || c.callId !== id || c.direction !== "incoming") return;
      sessionStorage.removeItem("autoAcceptCall");
      acceptCall();
    };
    window.addEventListener("answerCallFromNotification", onAnswerRequest);
    return () => window.removeEventListener("answerCallFromNotification", onAnswerRequest);
  }, [acceptCall]);

  // Hang up cleanly if the tab is closed mid-call.
  useEffect(() => {
    const onUnload = () => {
      const c = call();
      if (c) socketRef.current?.emit("callEnded", { callId: c.callId });
    };
    window.addEventListener("pagehide", onUnload);
    return () => window.removeEventListener("pagehide", onUnload);
  }, []);

  /** Redial the call that just failed on permissions. Consumes the attempt. */
  const retryLastCall = useCallback(() => {
    const a = lastAttemptRef.current;
    lastAttemptRef.current = null;
    rtcRef.current?.cleanup(); // drop the cached rejection so we ask again
    if (!a) return null;
    return initiateCall(a.receiverId, a.receiverName, a.callType, a.receiverImage);
  }, [initiateCall]);

  return {
    initiateCall,
    acceptCall,
    answerCall: acceptCall,
    rejectCall,
    endCall,
    retryLastCall,
    lastAttemptRef,
    onConnectionState,
  };
};

export default useCallManager;
