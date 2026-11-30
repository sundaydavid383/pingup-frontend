import React, { useContext, useEffect, useState, useRef } from "react";
import {
  Phone,
  PhoneOff,
  Mic,
  MicOff,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
  Maximize2,
  Minimize2,
  Settings
} from "lucide-react";
import { CallContext } from "../../context/CallContext";

/**
 * VideoCallUI
 * 
 * Displays video call interface with:
 * - Local video stream (self)
 * - Remote video stream (other user)
 * - Call controls (mute, video toggle, speaker, end call)
 * - Call timer
 * - Picture-in-picture mode
 */

const VideoCallUI = ({
  localStream,
  remoteStream,
  onEndCall,
  onMuteToggle,
  onVideoToggle,
  onSpeakerToggle,
  isMuted = false,
  isVideoDisabled = false,
  isSpeakerOn = true,
  isMinimized = false,
  onMinimize,
  onExpand,
}) => {
  const callContext = useContext(CallContext);
  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const [callTimer, setCallTimer] = useState("00:00");
  const timerIntervalRef = useRef(null);

  const call = callContext && callContext.currentCall ? callContext.currentCall : null;
  const peerName = call?.direction === "incoming" ? call.initiatorName : call?.receiverName;
  const peerImage = call?.direction === "incoming" ? call.initiatorImage : call?.receiverImage;
  const callStatusMessage = callContext?.callStatusMessage;
  const connectedStatus = callContext?.CALL_STATES?.CONNECTED;
  const connectingStatus = callContext?.CALL_STATES?.CONNECTING;
  const setCallStatusMessage = callContext?.setCallStatusMessage;

  // Debug: Log video call state
  useEffect(() => {
    console.log("📞 VideoCallUI: Component rendered", {
      callId: call?.callId,
      status: call?.status,
      hasLocalStream: !!localStream,
      hasRemoteStream: !!remoteStream,
      isMuted,
      isVideoDisabled,
      isSpeakerOn
    });
  }, [call, localStream, remoteStream, isMuted, isVideoDisabled, isSpeakerOn]);

  // Update local video
  useEffect(() => {
    if (localVideoRef.current && localStream) {
      localVideoRef.current.srcObject = localStream;
      console.log("📞 VideoCallUI: Local video stream attached");
    }
  }, [localStream, isMinimized]);

  // Update remote video
  useEffect(() => {
    if (remoteVideoRef.current && remoteStream) {
      remoteVideoRef.current.srcObject = remoteStream;
      console.log("📞 VideoCallUI: Remote video stream attached");
    }
  }, [remoteStream, isMinimized]);

  // Update call timer
  const timerStartedRef = useRef(false);
const callStartTimeRef = useRef(null);

useEffect(() => {
      if (call?.status === connectedStatus && !timerStartedRef.current) {
      console.log("📞 VideoCallUI: Call connected, starting timer");
      timerStartedRef.current = true;
      callStartTimeRef.current = Date.now();

      timerIntervalRef.current = setInterval(() => {
        const elapsed = Math.floor((Date.now() - callStartTimeRef.current) / 1000);
        const hours = Math.floor(elapsed / 3600);
        const minutes = Math.floor((elapsed % 3600) / 60);
        const seconds = elapsed % 60;

        if (hours > 0) {
          setCallTimer(
            `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`
          );
        } else {
          setCallTimer(
            `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`
          );
        }
      }, 1000);
    }

return () => {
    if (timerIntervalRef.current) {
        clearInterval(timerIntervalRef.current);
        timerIntervalRef.current = null;
    }
};
  }, [call?.status, connectedStatus]);

  useEffect(() => {
    if (callStatusMessage) return;
    if (call?.status === connectedStatus) {
      setCallStatusMessage?.("✅ Connected");
    } else if (call?.status === connectingStatus) {
      console.log("📞 VideoCallUI: Call is connecting, showing connecting status");
      setCallStatusMessage?.("🔗 Connecting to " + (peerName || "contact") + "...");
    }
  }, [call?.status, callStatusMessage, connectedStatus, connectingStatus, peerName, setCallStatusMessage]);

  const handlePiP = async () => {
    try {
      console.log("📞 VideoCallUI: Picture-in-Picture toggle");
      if (remoteVideoRef.current) {
        if (document.pictureInPictureElement) {
          await document.exitPictureInPicture();
        } else {
          await remoteVideoRef.current.requestPictureInPicture();
        }
      }
    } catch (error) {
      console.error("📞 VideoCallUI: PiP error:", error);
    }
  };

  if (!call || !localStream) {
    return null;
  }

  if (isMinimized) {
    return (
      <div className="sc-call-mini-video" role="region" aria-label="Ongoing video call">
        {remoteStream ? (
          <video ref={remoteVideoRef} autoPlay playsInline className="sc-call-mini-remote" />
        ) : (
          <div className="sc-call-mini-placeholder">{peerName || "Connecting…"}</div>
        )}
        <video ref={localVideoRef} autoPlay playsInline muted className="sc-call-mini-local" />
        <div className="sc-call-mini-video-controls">
          <span>{peerName || "Video call"} · {callTimer}</span>
          <button type="button" onClick={onExpand} aria-label="Expand call" title="Return to call"><Maximize2 size={17} /></button>
          <button type="button" className="sc-call-mini-end" onClick={onEndCall} aria-label="End call" title="End call"><PhoneOff size={17} /></button>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[10000] bg-black flex flex-col" role="dialog" aria-modal="true" aria-label={`Video call with ${peerName || "contact"}`}>
      <button type="button" className="sc-call-minimize-button" onClick={onMinimize} aria-label="Continue call in background" title="Continue in background">
        <Minimize2 size={19} />
      </button>
      {/* Remote Video - Full screen */}
      <div className="flex-1 relative bg-gray-900">
        {remoteStream ? (
          <video
            ref={remoteVideoRef}
            autoPlay
            playsInline
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center">
            <div className="text-center">
              <div className="w-24 h-24 rounded-full bg-gray-700 mx-auto mb-4 flex items-center justify-center">
                <img
                  src={peerImage || "https://via.placeholder.com/100"}
                  alt={peerName}
                  className="w-full h-full object-cover rounded-full"
                />
              </div>
              <p className="text-white text-lg font-semibold">{peerName}</p>
              <p className="text-gray-400 text-sm mt-2">
                {callStatusMessage || (call.status === (callContext && callContext.CALL_STATES && callContext.CALL_STATES.CONNECTED) 
                  ? '✅ Connected' 
                  : call.status === (callContext && callContext.CALL_STATES && callContext.CALL_STATES.RINGING)
                    ? '🔔 Ringing...'
                    : call.error 
                      ? `❌ Call failed — ${call.error}`
                      : '⏳ Connecting...')}
              </p>
            </div>
          </div>
        )}

        {/* Local Video - Picture in Picture */}
        <div className="absolute bottom-4 right-4 w-32 h-40 rounded-lg overflow-hidden shadow-xl border-2 border-white bg-black">
          <video
            ref={localVideoRef}
            autoPlay
            playsInline
            muted
            className="w-full h-full object-cover transform scale-x-[-1]"
          />
        </div>

        {/* Call Timer */}
        <div className="absolute top-4 left-1/2 transform -translate-x-1/2 bg-black/50 backdrop-blur px-4 py-2 rounded-full">
          <span className="text-white font-mono font-bold text-lg">{callTimer}</span>
        </div>

        {/* Connection Status */}
        {!remoteStream && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div className="text-center">
              <div className="inline-block">
                <div className="w-12 h-12 rounded-full border-4 border-transparent border-t-white border-r-white animate-spin"></div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Control Bar */}
      <div className="bg-black/80 backdrop-blur border-t border-gray-700 px-4 py-4 flex items-center justify-center gap-4">
        {/* Mute Audio */}
        <button
          onClick={() => {
            console.log("📞 VideoCallUI: Mute toggle clicked", { currentlyMuted: isMuted });
            onMuteToggle && onMuteToggle(!isMuted);
          }}
          className={`p-3 rounded-full transition-all ${isMuted
              ? "bg-red-600 hover:bg-red-700"
              : "bg-gray-700 hover:bg-gray-600"
            }`}
          title={isMuted ? "Unmute" : "Mute"}
        >
          {isMuted ? (
            <MicOff size={24} className="text-white" />
          ) : (
            <Mic size={24} className="text-white" />
          )}
        </button>

        {/* Toggle Video */}
        <button
          onClick={() => {
            console.log("📞 VideoCallUI: Video toggle clicked", { currentlyDisabled: isVideoDisabled });
            onVideoToggle && onVideoToggle(!isVideoDisabled);
          }}
          className={`p-3 rounded-full transition-all ${isVideoDisabled
              ? "bg-red-600 hover:bg-red-700"
              : "bg-gray-700 hover:bg-gray-600"
            }`}
          title={isVideoDisabled ? "Start Video" : "Stop Video"}
        >
          {isVideoDisabled ? (
            <VideoOff size={24} className="text-white" />
          ) : (
            <Video size={24} className="text-white" />
          )}
        </button>

        {/* Speaker */}
        <button
          onClick={() => {
            console.log("📞 VideoCallUI: Speaker toggle clicked", { currentlySpeakerOn: isSpeakerOn });
            onSpeakerToggle && onSpeakerToggle(!isSpeakerOn);
          }}
          className={`p-3 rounded-full transition-all ${isSpeakerOn
              ? "bg-gray-700 hover:bg-gray-600"
              : "bg-red-600 hover:bg-red-700"
            }`}
          title={isSpeakerOn ? "Mute Speaker" : "Unmute Speaker"}
        >
          {isSpeakerOn ? (
            <Volume2 size={24} className="text-white" />
          ) : (
            <VolumeX size={24} className="text-white" />
          )}
        </button>

        {/* Picture in Picture */}
        <button
          onClick={handlePiP}
          className="p-3 rounded-full bg-gray-700 hover:bg-gray-600 transition-all"
          title="Picture in Picture"
        >
          <Maximize2 size={24} className="text-white" />
        </button>

        {/* Settings/More Options */}
        <button
          className="p-3 rounded-full bg-gray-700 hover:bg-gray-600 transition-all"
          title="More options"
        >
          <Settings size={24} className="text-white" />
        </button>

        {/* End Call - PROMINENT */}
        <button
          onClick={() => {
            console.log("📞 VideoCallUI: End call button clicked");
            onEndCall();
          }}
          className="p-4 rounded-full bg-red-600 hover:bg-red-700 transition-all ml-4 shadow-lg hover:shadow-xl"
          title="End Call"
        >
          <PhoneOff size={24} className="text-white" />
        </button>
      </div>
    </div>
  );
};

export default VideoCallUI;
