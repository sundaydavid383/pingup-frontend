import React, { useEffect } from "react";
import { createPortal } from "react-dom";
import { Maximize2, Minimize2, Mic, Send, Trash2, X } from "lucide-react";
import AudioMessage from "./AudioMessage";

const VoiceRecorderPreview = ({
  audioURL,
  recording,
  stopRecording,
  cancelRecording,
  togglePause,
  isPaused = false,
  recordTime,
  setAudioURL,
  isMinimized,
  onMinimize,
  onExpand,
  scrollToBottom,
  sendMessage,
}) => {
  useEffect(() => {
    if (!audioURL && !recording) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === "Escape" && !isMinimized) onMinimize();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [audioURL, recording, isMinimized, onMinimize]);

  if (!audioURL && !recording) return null;

  const content = audioURL ? (
    <div className="voice-note-preview">
      <div className="voice-note-audio">
        <AudioMessage msg={{ media_url: audioURL }} />
      </div>
      <button
        type="button"
        onClick={() => {
          URL.revokeObjectURL(audioURL);
          setAudioURL(null);
        }}
        className="voice-note-action is-delete"
        title="Delete recording"
        aria-label="Delete recording"
      >
        <Trash2 size={18} />
      </button>
      <button
        type="button"
        onClick={() => {
          scrollToBottom();
          sendMessage();
        }}
        className="voice-note-action is-send"
        title="Send voice note"
        aria-label="Send voice note"
      >
        <Send size={18} />
      </button>
    </div>
  ) : (
    <div className="recording-container">
      <button type="button" onClick={stopRecording} className="recording-stop" title="Stop recording" aria-label="Stop recording">
        <svg viewBox="0 0 24 24" fill="currentColor" className="w-6 h-6">
          <rect x="6" y="6" width="12" height="12" rx="2" />
        </svg>
      </button>

      <div className="recording-center">
        <div className="flex items-center gap-2 mb-1">
          <span className="w-2 h-2 bg-red-500 rounded-full animate-pulse" />
          <span className="text-xs text-red-500 font-medium">{isPaused ? "PAUSED" : "RECORDING"}</span>
        </div>
        <span className="recording-timer">
          {Math.floor(recordTime / 60)}:{String(recordTime % 60).padStart(2, "0")}
        </span>
        <div className="recording-waveform">
          {[...Array(7)].map((_, index) => (
            <div
              key={index}
              className={`wave-bar ${isPaused ? "paused" : "active"}`}
              style={{ animationDelay: `${index * 0.1}s` }}
            />
          ))}
        </div>
      </div>

      <div className="recording-actions">
        <button type="button" onClick={cancelRecording} className="recording-delete" title="Cancel recording" aria-label="Cancel recording">
          <X size={19} />
        </button>
        <button
          type="button"
          onClick={togglePause}
          className="recording-pause"
          title={isPaused ? "Resume recording" : "Pause recording"}
          aria-label={isPaused ? "Resume recording" : "Pause recording"}
        >
          {isPaused ? (
            <svg viewBox="0 0 24 24" fill="currentColor" className="w-6 h-6">
              <polygon points="5 3 19 12 5 21 5 3" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" fill="currentColor" className="w-6 h-6">
              <rect x="6" y="4" width="4" height="16" rx="1" />
              <rect x="14" y="4" width="4" height="16" rx="1" />
            </svg>
          )}
        </button>
      </div>
    </div>
  );

  return createPortal(
    <>
      {!isMinimized && <div className="voice-note-backdrop" aria-hidden="true" />}
      <section
        className={`voice-note-dialog${isMinimized ? " is-minimized" : ""}`}
        role={isMinimized ? "region" : "dialog"}
        aria-modal={isMinimized ? undefined : "true"}
        aria-label={recording ? "Voice recording controls" : "Voice note preview"}
      >
        <header className="voice-note-header">
          <div className="voice-note-title">
            <span className={`voice-note-mark${recording ? " is-recording" : ""}`}><Mic size={16} /></span>
            <div>
              <strong>{recording ? "Recording voice note" : "Listen to your voice note"}</strong>
              <span>{recording ? "You can minimize this and keep recording" : "Preview before sending"}</span>
            </div>
          </div>
          <button
            type="button"
            className="voice-note-minimize"
            onClick={isMinimized ? onExpand : onMinimize}
            aria-label={isMinimized ? "Expand voice note" : "Minimize voice note"}
            title={isMinimized ? "Expand" : "Minimize"}
          >
            {isMinimized ? <Maximize2 size={17} /> : <Minimize2 size={17} />}
          </button>
        </header>
        <div className="recording-wrapper">{content}</div>
      </section>
    </>,
    document.body
  );
};

export default VoiceRecorderPreview;
