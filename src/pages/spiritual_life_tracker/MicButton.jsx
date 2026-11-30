import { Mic, MicOff, Square, Loader2, AlertTriangle, Volume2 } from "lucide-react";

// The big mic on the Scripture Assistant page (styled in scripture.css).
// Purely visual — VoiceInput decides when it listens.
export default function MicButton({
  listening,
  session = false,
  muted = false,
  onToggleMute,
  toggleListening,
  disabled,
  statusMessage,
  stage,
  liveText = "",
}) {
  const isError = stage === "error";
  const isBusy = stage === "searching";
  const isSpeaking = stage === "tts";

  const mode = isError ? "is-error" : listening ? "is-listening" : isBusy || isSpeaking ? "is-busy" : "";
  const statusMode = isError ? "is-error" : listening ? "is-listening" : isBusy || isSpeaking ? "is-busy" : "";

  const icon = isError ? <AlertTriangle />
    : isSpeaking ? <Volume2 />
      : isBusy ? <Loader2 className="animate-spin" />
        : session ? <Square fill="currentColor" style={{ width: 28, height: 28 }} />
          : <Mic />;

  const label = isSpeaking ? "Stop reading and listen"
    : session ? "Turn the mic off"
      : isError ? "Try the mic again"
        : "Start listening";

  return (
    <div className="sa-hero">
      <div className={`sa-mic-stage ${listening ? "is-listening" : "is-idle"}`}>
        <span className="sa-ring" />
        <span className="sa-ring" />
        <span className="sa-ring" />
        <span className="sa-halo" />
        <button
          type="button"
          className={`sa-mic ${mode} ${session ? "is-session" : ""}`}
          onClick={toggleListening}
          disabled={disabled}
          aria-pressed={session}
          aria-label={label}
          title={label}
        >
          {icon}
        </button>
      </div>

      {session && (
        <span className="sa-session-badge">
          <span className="sa-session-dot" /> Hands-free on · say “stop” to finish
        </span>
      )}

      {/* Mute the mic for this session without ending it */}
      {session && onToggleMute && (
        <button
          type="button"
          className="sa-mute-btn"
          onClick={onToggleMute}
          aria-pressed={muted}
          aria-label={muted ? "Unmute the microphone" : "Mute the microphone for this session"}
          title={muted ? "Unmute" : "Mute for this session"}
          style={{
            marginTop: 8,
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            padding: "6px 12px",
            borderRadius: 999,
            border: "1px solid var(--pro-border, #e2e8f0)",
            background: muted ? "var(--pro-accent, #2f5bd8)" : "var(--pro-surface, #fff)",
            color: muted ? "#fff" : "var(--pro-text, #141a2e)",
            font: "600 13px/1 var(--pro-font, inherit)",
            cursor: "pointer",
          }}
        >
          {muted ? <MicOff size={16} /> : <Mic size={16} />}
          <span>{muted ? "Unmute" : "Mute"}</span>
        </button>
      )}

      <p className={`sa-status ${statusMode}`} role="status" aria-live="polite">{statusMessage}</p>

      {/* What we're hearing, as it's heard */}
      <p className="sa-live" aria-live="polite">{listening && liveText ? `“${liveText}”` : ""}</p>
    </div>
  );
}
