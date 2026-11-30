import React, { useContext, useEffect, useRef, useCallback, useState } from "react";
import { createPortal } from "react-dom";
import { PhoneOff, Phone, Video, X, Minimize2, Maximize2 } from "lucide-react";
import { CallContext } from "../../context/CallContext";
import { useExclusiveOverlay } from "../../context/OverlayContext";
import { useSocket } from "../../context/useSocket";
import useWebRTC from "../../hooks/useWebRTC";
import useCallManager from "../../hooks/useCallManager";
import IncomingCallModal from "./IncomingCallModal";
import VideoCallUI from "./VideoCallUI";
import AudioCallUI from "./AudioCallUI";
import CallPermissionModal from "./CallPermissionModal";
import "./callStatus.css";
import ProfileAvatar from "../shared/ProfileAvatar";

/**
 * CallContainer — mounts once around the app and renders whichever call UI
 * matches the current call state. It stays mounted through socket reconnects
 * (peer-to-peer media keeps flowing while signalling reconnects).
 */
const CallContainer = ({ user, children }) => {
  const callContext = useContext(CallContext);
  const { socket } = useSocket() || {};
  const connStateRef = useRef(null);
  const [isMinimized, setIsMinimized] = useState(false);

  const onConnectionState = useCallback((s) => connStateRef.current?.(s), []);

  /**
   * A microphone/camera failure isn't a toast — it's a dead end until the
   * person changes a browser setting. Those get the step-by-step guide;
   * everything else stays a transient message.
   */
  const onError = useCallback((err) => {
    if (err?.code === "MEDIA" && err.reason) {
      callContext?.setMediaIssue?.({ reason: err.reason, video: !!err.video });
      return;
    }
    callContext?.setCallError(err.message);
  }, [callContext]);

  const webrtc = useWebRTC({ socket, onConnectionState, onError });
  const manager = useCallManager({ socket, user, webrtcManager: webrtc });
  connStateRef.current = manager.onConnectionState;
  const currentCallId = callContext?.currentCall?.callId;

  /* A ringing or connected call owns the screen: the mini players, the Bible
     bar, the page guide and the scripture sheet all stand down for it. */
  useExclusiveOverlay("call", Boolean(currentCallId) && !isMinimized, () => {}, "stage");

  useEffect(() => {
    setIsMinimized(false);
  }, [currentCallId]);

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

  const callUi = (
    <>
      {isIncomingRinging && (
        <IncomingCallModal onAccept={() => manager.acceptCall()} onReject={(reason) => manager.rejectCall(reason)} />
      )}

      {isActive && call.type === T.VIDEO && (
        <VideoCallUI
          {...controls}
          isMinimized={isMinimized}
          onMinimize={() => setIsMinimized(true)}
          onExpand={() => setIsMinimized(false)}
          onVideoToggle={(disabled) => {
            webrtc.setVideoEnabled(!disabled);
            callContext.toggleVideo(disabled);
          }}
          isVideoDisabled={call.videoDisabled}
        />
      )}
      {isActive && call.type !== T.VIDEO && (
        <AudioCallUI {...controls} isMinimized={isMinimized} onMinimize={() => setIsMinimized(true)} onExpand={() => setIsMinimized(false)} />
      )}

      {!isMinimized && (isOutgoingPending || isEnded) && (
        <CallStatusCard
          call={call}
          message={callStatusMessage}
          ended={isEnded}
          onMinimize={() => setIsMinimized(true)}
          onCancel={() => (isEnded ? callContext.clearCall() : manager.endCall())}
        />
      )}

      {isMinimized && call && !isActive && (
        <CallFloatingBar
          call={call}
          message={callStatusMessage}
          ended={isEnded}
          onExpand={() => setIsMinimized(false)}
          onEnd={() => (isEnded ? callContext.clearCall() : manager.endCall())}
        />
      )}

      {/* Microphone / camera blocked: the fix, spelled out for this browser. */}
      {callContext.mediaIssue && (
        <CallPermissionModal
          reason={callContext.mediaIssue.reason}
          video={callContext.mediaIssue.video}
          onClose={() => {
            if (manager.lastAttemptRef) manager.lastAttemptRef.current = null;
            callContext.setMediaIssue(null);
          }}
          onRetry={async () => {
            const pending = manager.lastAttemptRef?.current;
            callContext.setMediaIssue(null);
            if (pending) {
              // An outgoing call we abandoned — place it again.
              manager.retryLastCall();
              return;
            }
            // An incoming call we couldn't answer: just get the permission
            // sorted now so the next ring goes through. A failure re-opens
            // this modal through the usual error path.
            webrtc.cleanup();
            try {
              await webrtc.prepareMedia(callContext.mediaIssue?.video ? "video" : "audio");
              webrtc.cleanup(); // release the mic until a real call needs it
            } catch { /* the guide comes back with the reason */ }
          }}
          onVoiceInstead={() => {
            const a = manager.lastAttemptRef?.current;
            callContext.setMediaIssue(null);
            if (a) manager.initiateCall(a.receiverId, a.receiverName, "audio", a.receiverImage);
          }}
        />
      )}

      {!call && callStatusMessage && <div className="csc-toast" role="status">{callStatusMessage}</div>}
      {callContext.callError && !isEnded && (
        <div className="csc-toast csc-toast-error" role="alert">{callContext.callError}</div>
      )}
    </>
  );

  return (
    <div className="relative w-full h-full">
      {children}
      {createPortal(callUi, document.body)}
    </div>
  );
};

const CallStatusCard = ({ call, message, ended, onCancel, onMinimize }) => {
  const isVideo = call.type === "video";
  const incoming = call.direction === "incoming";
  const name = incoming ? call.initiatorName || "Contact" : call.receiverName || "Contact";
  // ProfileAvatar looks the photo up by id when the call payload has none.
  const person = incoming
    ? { _id: call.initiatorId, name, profilePicUrl: call.initiatorImage || "" }
    : { _id: call.receiverId, name, profilePicUrl: call.receiverImage || "" };
  return (
    <div className="csc-backdrop">
      <div className={`csc-card${ended ? " csc-ended" : ""}`} role="dialog" aria-live="polite">
        {!ended && (
          <button type="button" className="csc-minimize" onClick={onMinimize} aria-label="Continue call in background" title="Continue in background">
            <Minimize2 size={17} />
          </button>
        )}
        <div className="sc-eyebrow" style={{ textAlign: "center" }}>
          {isVideo ? <Video size={12} /> : <Phone size={12} />} {isVideo ? "Video call" : "Voice call"}
        </div>
        <div className="csc-avatar-wrap">
          {!ended && <span className="csc-wave" />}
          {!ended && <span className="csc-wave csc-wave-2" />}
          <ProfileAvatar user={person} size={96} className="csc-avatar" />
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

const CallFloatingBar = ({ call, message, ended, onExpand, onEnd }) => {
  const isIncoming = call.direction === "incoming";
  const name = isIncoming ? call.initiatorName : call.receiverName;
  const callType = call.type === "video" ? "Video" : "Voice";
  return (
    <div className="sc-call-mini" role="region" aria-label={`${callType} call controls`}>
      <div className="sc-call-mini-copy">
        <span className="sc-call-mini-title">{ended ? "Call ended" : `${callType} call`}</span>
        <span className="sc-call-mini-subtitle">{name || "Contact"}{message ? ` · ${message}` : ""}</span>
      </div>
      <button type="button" onClick={onExpand} aria-label="Expand call" title="Return to call">
        <Maximize2 size={18} />
      </button>
      <button type="button" className="sc-call-mini-end" onClick={onEnd} aria-label={ended ? "Dismiss call" : "End call"} title={ended ? "Dismiss" : "End call"}>
        {ended ? <X size={18} /> : <PhoneOff size={18} />}
      </button>
    </div>
  );
};

export default CallContainer;
