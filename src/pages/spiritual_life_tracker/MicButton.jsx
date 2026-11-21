import { Mic, Square, Loader2, AlertTriangle, Volume2 } from "lucide-react";

// The big mic on the Scripture Assistant page (styled in scripture.css).
// Purely visual — VoiceInput decides when it listens.
export default function MicButton({
  listening,
  session = false,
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

      <p className={`sa-status ${statusMode}`} role="status" aria-live="polite">{statusMessage}</p>

      {/* What we're hearing, as it's heard */}
      <p className="sa-live" aria-live="polite">{listening && liveText ? `“${liveText}”` : ""}</p>
    </div>
  );
}
