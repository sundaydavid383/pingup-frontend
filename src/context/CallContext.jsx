import React, { createContext, useState, useCallback, useRef, useMemo } from "react";
import { useAuth } from "./AuthContext";

/**
 * CallContext — call *state* only. All signalling (socket emits) lives in
 * useCallManager so every action is sent exactly once.
 */
export const CallContext = createContext();

const CALL_STATES = {
  IDLE: "IDLE",
  INITIATING: "INITIATING",
  RINGING: "RINGING",
  CONNECTING: "CONNECTING",
  CONNECTED: "CONNECTED",
  ENDED: "ENDED",
  REJECTED: "REJECTED",
  CANCELLED: "CANCELLED",
  MISSED: "MISSED",
  FAILED: "FAILED",
};

const CALL_TYPES = { AUDIO: "audio", VIDEO: "video" };

const LIVE_STATES = new Set([CALL_STATES.INITIATING, CALL_STATES.RINGING, CALL_STATES.CONNECTING, CALL_STATES.CONNECTED]);

const newCallId = () =>
  `call_${Date.now()}_${(crypto.randomUUID?.() || Math.random().toString(36).slice(2)).slice(0, 12)}`;

export const CallProvider = ({ children }) => {
  const callManagerRef = useRef(null);
  const [currentCall, setCurrentCall] = useState(null);
  const [callHistory, setCallHistory] = useState([]);
  const [callError, setCallError] = useState(null);
  const [callStatusMessage, setCallStatusMessage] = useState(null);
  /**
   * A call that couldn't get a microphone or camera:
   * { reason, video, retry? } — rendered as step-by-step guidance rather
   * than a toast that disappears before anyone can act on it.
   */
  const [mediaIssue, setMediaIssue] = useState(null);
  const currentCallRef = useRef(null);
  currentCallRef.current = currentCall;
  const { user } = useAuth();

  const patch = useCallback((changes) => {
    setCurrentCall((prev) => (prev ? { ...prev, ...changes } : prev));
  }, []);

  const hasActiveCall = useCallback(() => {
    const c = currentCallRef.current;
    return !!c && LIVE_STATES.has(c.status);
  }, []);

  const initiateCall = useCallback(
    (receiverId, receiverName, callType = CALL_TYPES.VIDEO, receiverImage = null) => {
      if (hasActiveCall()) return null;
      const callId = newCallId();
      setCallError(null);
      setCallStatusMessage(`Calling ${receiverName || ""}…`);
      setCurrentCall({
        callId,
        type: callType,
        status: CALL_STATES.INITIATING,
        direction: "outgoing",
        initiatorId: user?._id || null,
        initiatorName: user?.name || null,
        initiatorImage: user?.profilePicUrl || null,
        receiverId,
        receiverName,
        receiverImage,
        startTime: null,
        duration: 0,
        muted: false,
        videoDisabled: false,
        speakerOn: true,
      });
      return callId;
    },
    [user, hasActiveCall]
  );

  const handleIncomingCall = useCallback((callData) => {
    if (hasActiveCall()) return false;
    setCallError(null);
    setCurrentCall({
      ...callData,
      status: CALL_STATES.RINGING,
      direction: "incoming",
      startTime: null,
      duration: 0,
      muted: false,
      videoDisabled: false,
      speakerOn: true,
    });
    return true;
  }, [hasActiveCall]);

  const setCallRinging = useCallback(() => patch({ status: CALL_STATES.RINGING }), [patch]);
  const acceptCall = useCallback(() => patch({ status: CALL_STATES.CONNECTING }), [patch]);
  const setCallConnecting = acceptCall;

  const setCallConnected = useCallback(() => {
    setCurrentCall((prev) => {
      if (!prev || prev.status === CALL_STATES.CONNECTED) return prev;
      return { ...prev, status: CALL_STATES.CONNECTED, startTime: prev.startTime || new Date() };
    });
    setCallStatusMessage(null);
  }, []);

  const rejectCall = useCallback((reason = "declined") => patch({ status: CALL_STATES.REJECTED, rejectReason: reason }), [patch]);

  const toggleAudio = useCallback((muted) => patch({ muted }), [patch]);
  const toggleVideo = useCallback((videoDisabled) => patch({ videoDisabled }), [patch]);
  const toggleSpeaker = useCallback((speakerOn) => patch({ speakerOn }), [patch]);

  const endCall = useCallback(() => {
    setCurrentCall((prev) => {
      if (!prev) return prev;
      const endTime = new Date();
      const duration = prev.startTime ? Math.floor((endTime - prev.startTime) / 1000) : 0;
      setCallHistory((h) => [{ ...prev, status: CALL_STATES.ENDED, endTime, duration }, ...h.slice(0, 49)]);
      return null;
    });
  }, []);

  const clearCall = useCallback(() => {
    setCurrentCall(null);
    setCallError(null);
  }, []);

  const setError = useCallback((error) => {
    setCallError(error);
    patch({ status: CALL_STATES.FAILED });
  }, [patch]);

  const updateDuration = useCallback(() => {
    setCurrentCall((prev) =>
      prev?.startTime ? { ...prev, duration: Math.floor((Date.now() - prev.startTime) / 1000) } : prev
    );
  }, []);

  const getCallStatus = useCallback(() => currentCallRef.current?.status || CALL_STATES.IDLE, []);

  const value = useMemo(
    () => ({
      callManagerRef,
      currentCall,
      currentCallRef,
      callHistory,
      callError,
      setCallError,
      callStatusMessage,
      setCallStatusMessage,
      mediaIssue,
      setMediaIssue,
      CALL_STATES,
      CALL_TYPES,
      initiateCall,
      handleIncomingCall,
      setCallRinging,
      acceptCall,
      answerCall: acceptCall,
      setCallConnecting,
      rejectCall,
      setCallConnected,
      endCall,
      clearCall,
      setError,
      toggleAudio,
      toggleVideo,
      toggleSpeaker,
      updateDuration,
      getCallStatus,
      hasActiveCall,
    }),
    [
      currentCall, callHistory, callError, callStatusMessage, mediaIssue, initiateCall, handleIncomingCall, setCallRinging,
      acceptCall, setCallConnecting, rejectCall, setCallConnected, endCall, clearCall, setError, toggleAudio,
      toggleVideo, toggleSpeaker, updateDuration, getCallStatus, hasActiveCall,
    ]
  );

  return <CallContext.Provider value={value}>{children}</CallContext.Provider>;
};

export { CALL_TYPES, CALL_STATES };
export default CallContext;
