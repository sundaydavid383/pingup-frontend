import React, { useContext, useEffect, useRef, useCallback } from "react";
import { PhoneOff, Phone, Video, X } from "lucide-react";
import { CallContext } from "../../context/CallContext";
import { useSocket } from "../../context/useSocket";
import useWebRTC from "../../hooks/useWebRTC";
import useCallManager from "../../hooks/useCallManager";
import IncomingCallModal from "./IncomingCallModal";
import VideoCallUI from "./VideoCallUI";
import AudioCallUI from "./AudioCallUI";
import "./callStatus.css";

/**
 * CallContainer — mounts once around the app and renders whichever call UI
 * matches the current call state. It stays mounted through socket reconnects
 * (peer-to-peer media keeps flowing while signalling reconnects).
 */
const CallContainer = ({ user, children }) => {
  const callContext = useContext(CallContext);
  const { socket } = useSocket() || {};
  const connStateRef = useRef(null);

  const onConnectionState = useCallback((s) => connStateRef.current?.(s), []);
  const onError = useCallback((err) => callContext?.setCallError(err.message), [callContext]);

  const webrtc = useWebRTC({ socket, onConnectionState, onError });
  const manager = useCallManager({ socket, user, webrtcManager: webrtc });
  connStateRef.current = manager.onConnectionState;

  // Expose to useCall() (ChatBox call buttons etc.)
  useEffect(() => {
    if (callContext?.callManagerRef) callContext.callManagerRef.current = manager;
  }, [manager, callContext]);

  // Tick the call duration once a second while connected.
  const connected = callContext?.currentCall?.status === callContext?.CALL_STATES?.CONNECTED;
  useEffect(() => {
    if (!connected) return;
    const t = setInterval(() => callContext.updateDuration(), 1000);
    return () => clearInterval(t);
  }, [connected, callContext]);

  // Auto-dismiss call errors.
  useEffect(() => {
    if (!callContext?.callError) return;
    const t = setTimeout(() => callContext.setCallError(null), 5000);
    return () => clearTimeout(t);
  }, [callContext?.callError, callContext]);

  if (!callContext) return children;

  const { currentCall: call, CALL_STATES: S, CALL_TYPES: T, callStatusMessage } = callContext;
  const isIncomingRinging = call?.status === S.RINGING && call?.direction === "incoming";
  const isOutgoingPending =
    call?.direction === "outgoing" && [S.INITIATING, S.RINGING].includes(call.status);
  const isActive = call && [S.CONNECTING, S.CONNECTED].includes(call.status);
  const isEnded = call && [S.REJECTED, S.FAILED].includes(call.status);

  const controls = {
    localStream: webrtc.localStream,
    remoteStream: webrtc.remoteStream,
    onEndCall: () => manager.endCall(),
    onMuteToggle: (muted) => {
      webrtc.setAudioEnabled(!muted);
      callContext.toggleAudio(muted);
    },
    onSpeakerToggle: (enabled) => callContext.toggleSpeaker(enabled),
    isMuted: call?.muted,
    isSpeakerOn: call?.speakerOn,
  };

  return (
    <div className="relative w-full h-full">
      {children}

      {isIncomingRinging && (
        <IncomingCallModal onAccept={() => manager.acceptCall()} onReject={(reason) => manager.rejectCall(reason)} />
      )}

      {isActive && call.type === T.VIDEO && (
        <VideoCallUI
          {...controls}
          onVideoToggle={(disabled) => {
            webrtc.setVideoEnabled(!disabled);
            callContext.toggleVideo(disabled);
          }}
          isVideoDisabled={call.videoDisabled}
        />
      )}
      {isActive && call.type !== T.VIDEO && <AudioCallUI {...controls} />}

      {(isOutgoingPending || isEnded) && (
        <CallStatusCard
          call={call}
          message={callStatusMessage}
          ended={isEnded}
          onCancel={() => (isEnded ? callContext.clearCall() : manager.endCall())}
        />
      )}

      {/* "Missed call from …" etc. when no call is on screen */}
      {!call && callStatusMessage && <div className="csc-toast" role="status">{callStatusMessage}</div>}
      {callContext.callError && !isEnded && (
        <div className="csc-toast csc-toast-error" role="alert">{callContext.callError}</div>
      )}
    </div>
  );
};

const initials = (name = "") =>
  name.split(" ").map((p) => p[0]).filter(Boolean).slice(0, 2).join("").toUpperCase() || "?";

const CallStatusCard = ({ call, message, ended, onCancel }) => {
  const isVideo = call.type === "video";
  const name = call.receiverName || "Contact";
  return (
    <div className="csc-backdrop">
      <div className={`csc-card${ended ? " csc-ended" : ""}`} role="dialog" aria-live="polite">
        <div className="sc-eyebrow" style={{ textAlign: "center" }}>
          {isVideo ? <Video size={12} /> : <Phone size={12} />} {isVideo ? "Video call" : "Voice call"}
        </div>
        <div className="csc-avatar-wrap">
          {!ended && <span className="csc-wave" />}
          {!ended && <span className="csc-wave csc-wave-2" />}
          {call.receiverImage ? (
            <img className="csc-avatar" src={call.receiverImage} alt="" />
          ) : (
            <div className="csc-avatar csc-avatar-fallback">{initials(name)}</div>
          )}
        </div>
        <h2 className="sc-display csc-name">{name}</h2>
        <p className="csc-status">{message || (ended ? "Call ended" : "Calling…")}</p>
        <button
          className={`csc-hangup${ended ? " csc-dismiss" : ""}`}
          onClick={onCancel}
          aria-label={ended ? "Dismiss" : "Cancel call"}
        >
          {ended ? <X size={22} /> : <PhoneOff size={22} />}
        </button>
        <span className="csc-hint">{ended ? "Dismiss" : "Cancel"}</span>
      </div>
    </div>
  );
};

export default CallContainer;
