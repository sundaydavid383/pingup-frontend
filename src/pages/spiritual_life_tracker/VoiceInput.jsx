import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { MonitorX } from "lucide-react";
import MicButton from "./MicButton";
import { useTTS } from "../../context/TTSContext";

// Hands-free voice search using the browser's built-in speech recognition.
//
// One tap starts a SESSION. The session loops on its own:
//   listen → (user pauses) → search → read the verse aloud → listen again …
// The mic is paused while a verse is read aloud, so it never hears itself.
//
// The session ends by itself when the user would expect it to:
//   • they say "stop", "stop listening", "that's all", "thank you", "goodbye"…
//   • nobody speaks for a while (QUIET_STRIKES silent turns in a row)
//   • they leave the page or switch to another app/tab
//   • they tap the mic
//
// Tapping the mic while a verse is being read stops the reading and listens.

const QUIET_STRIKES = 3;     // ≈ 20s of silence (browsers time out ~6–8s per turn)
const RESTART_DELAY_MS = 350;

const END_PHRASES =
  /^(stop|stop listening|stop it|that'?s (all|it)|that is (all|it)|thank you|thanks|thank you jesus|goodbye|bye|good bye|turn (it )?off|switch off|i'?m done|i am done|done|exit|close|end|amen)$/i;

const ERRORS = {
  "mic-denied": "Microphone access is blocked — allow it in your browser settings, then tap the mic",
  "mic-unavailable": "No microphone found on this device",
  offline: "You're offline — voice search needs an internet connection",
  failed: "Something went wrong with the microphone — tap to try again",
};

const getSpeechRecognition = () =>
  typeof window !== "undefined" ? window.SpeechRecognition || window.webkitSpeechRecognition : null;

// Recognise the user's own English accent (en-NG, en-GB…) when available.
// If the browser rejects that accent, fall back to en-US for the session.
let accentUnsupported = false;
const speechLang = () => {
  const l = typeof navigator !== "undefined" ? navigator.language || "" : "";
  return !accentUnsupported && /^en-/i.test(l) ? l : "en-US";
};

const clean = (t) =>
  String(t || "").replace(/\b(um+|uh+|erm|hmm+)\b[,.]?/gi, " ").replace(/\s+/g, " ").trim();

const VoiceInput = forwardRef(({ onTranscript, onLiveText, onBeforeListen, busy, statusMessage, disabled }, ref) => {
  const supported = !!getSpeechRecognition();
  const [unsupported, setUnsupported] = useState(!supported); // also set if the engine fails at runtime
  const [session, setSession] = useState(false);   // hands-free mode on?
  const [stage, setStage] = useState("idle");      // idle | listening | searching | error
  const [note, setNote] = useState("");            // why the session ended, etc.
  const [liveText, setLiveText] = useState("");
  const { speakingRef } = useTTS();

  const sessionRef = useRef(false);
  sessionRef.current = session;
  const recognitionRef = useRef(null);
  const quietRef = useRef(0);          // consecutive turns with no speech
  const heardOnceRef = useRef(false);  // recognition has worked at least once this page load
  const restartTimer = useRef(null);
  const cbRef = useRef({ onTranscript, onLiveText, onBeforeListen });
  cbRef.current = { onTranscript, onLiveText, onBeforeListen };

  const endSession = useCallback((message = "") => {
    clearTimeout(restartTimer.current);
    setSession(false);
    sessionRef.current = false;
    quietRef.current = 0;
    recognitionRef.current?.abort();
    recognitionRef.current = null;
    setStage("idle");
    setLiveText("");
    setNote(message);
  }, []);

  const fail = useCallback((code) => {
    endSession();
    setNote(ERRORS[code] || ERRORS.failed);
    setStage("error");
  }, [endSession]);

  // One listening turn. Ends by itself when the user pauses.
  const listenOnce = useCallback(() => {
    const SR = getSpeechRecognition();
    if (!SR || recognitionRef.current || !sessionRef.current) return;
    if (speakingRef.current) return; // never listen while reading aloud

    const recognition = new SR();
    recognition.lang = speechLang();
    recognition.continuous = false;
    recognition.interimResults = true;
    let finalText = "";
    let latest = "";
    let handled = false;

    recognition.onresult = (e) => {
      heardOnceRef.current = true;
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) finalText += e.results[i][0].transcript + " ";
        else interim += e.results[i][0].transcript;
      }
      latest = clean(finalText + interim);
      setLiveText(latest);
      cbRef.current.onLiveText?.(latest);
    };

    recognition.onerror = (e) => {
      handled = true;
      recognitionRef.current = null;
      const err = e.error;
      if (err === "aborted") return;
      if (err === "no-speech") {
        // Silence — keep going a few times, then switch off quietly.
        quietRef.current += 1;
        if (quietRef.current >= QUIET_STRIKES) {
          endSession("The mic went to sleep after a quiet moment — tap it when you need me.");
        } else {
          setStage("idle"); // the loop below starts the next turn
        }
        return;
      }
      if (err === "language-not-supported" && recognition.lang !== "en-US") {
        accentUnsupported = true;
        setStage("idle"); // retry with US English
        return;
      }
      if (err === "not-allowed" || err === "service-not-allowed") {
        // Some browsers (e.g. Brave) expose the API but block the service.
        if (!heardOnceRef.current && err === "service-not-allowed") { endSession(); setUnsupported(true); return; }
        return fail("mic-denied");
      }
      if (err === "audio-capture") return fail("mic-unavailable");
      if (err === "network") {
        if (!navigator.onLine) return fail("offline");
        // Online but the speech service is unreachable → this browser can't do it.
        if (!heardOnceRef.current) { endSession(); setUnsupported(true); return; }
        return fail("offline");
      }
      fail("failed");
    };

    recognition.onend = async () => {
      recognitionRef.current = null;
      if (handled || !sessionRef.current) return;
      const text = clean(finalText) || latest;
      if (!text) {
        quietRef.current += 1;
        if (quietRef.current >= QUIET_STRIKES) {
          endSession("The mic went to sleep after a quiet moment — tap it when you need me.");
        } else setStage("idle");
        return;
      }
      quietRef.current = 0;

      if (END_PHRASES.test(text.replace(/[.!?,]/g, "").trim())) {
        endSession("Okay — I've stopped listening. Tap the mic whenever you need me.");
        return;
      }

      setStage("searching");
      try {
        await cbRef.current.onTranscript?.(text);
      } finally {
        setLiveText("");
        setStage((s) => (s === "searching" ? "idle" : s)); // loop resumes once reading finishes
      }
    };

    try {
      recognition.start();
      recognitionRef.current = recognition;
      setStage("listening");
    } catch {
      fail("failed");
    }
  }, [endSession, fail, speakingRef]);

  // The loop: whenever a session is on, nothing is being searched or read
  // aloud, and we're not already listening → start the next turn.
  useEffect(() => {
    if (!session || stage !== "idle" || busy) return;
    clearTimeout(restartTimer.current);
    restartTimer.current = setTimeout(listenOnce, RESTART_DELAY_MS);
    return () => clearTimeout(restartTimer.current);
  }, [session, stage, busy, listenOnce]);

  // Switching tab/app or leaving the page ends the session.
  useEffect(() => {
    const onHide = () => { if (document.visibilityState === "hidden" && sessionRef.current) endSession(); };
    document.addEventListener("visibilitychange", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      clearTimeout(restartTimer.current);
      recognitionRef.current?.abort();
    };
  }, [endSession]);

  // ---------- controls ----------
  const startSession = useCallback(() => {
    if (disabled || unsupported) return;
    cbRef.current.onBeforeListen?.(); // stop any reading
    setNote("");
    quietRef.current = 0;
    setSession(true);
    sessionRef.current = true;
    setStage("idle"); // the loop starts listening
  }, [disabled, unsupported]);

  const onMicTap = () => {
    if (busy === "speaking") {
      // Interrupt the reading and listen right away.
      cbRef.current.onBeforeListen?.();
      if (!session) startSession();
      return;
    }
    if (session) endSession("Mic off. Tap whenever you need me.");
    else startSession();
  };

  useImperativeHandle(ref, () => ({
    start: startSession,
    stop: () => endSession(),
    cancel: () => endSession(),
    isListening: () => stage === "listening",
  }), [startSession, endSession, stage]);

  // ---------- render ----------
  if (unsupported) {
    return (
      <div className="sa-unsupported" role="alert">
        <MonitorX size={22} />
        <div>
          <p className="sa-unsupported-title">Voice search isn't available in this browser</p>
          <p>
            Please open SpringsCircle in <b>Google Chrome</b>, <b>Microsoft Edge</b> or <b>Safari</b> to search by voice.
            You can still type a verse or reference below.
          </p>
        </div>
      </div>
    );
  }

  const listening = stage === "listening";
  const shownStage = stage === "error" ? "error"
    : listening ? "listening"
      : busy === "speaking" ? "tts"
        : stage === "searching" || busy === "searching" ? "searching"
          : "idle";

  const message =
    shownStage === "error" ? note
      : shownStage === "listening" ? "Listening… speak whenever you're ready"
        : shownStage === "searching" ? "Searching the scriptures…"
          : shownStage === "tts" ? (session ? "Reading aloud — I'll listen again when I finish" : "Reading aloud — tap the mic to speak")
            : session ? "Listening… speak whenever you're ready"
              : note || statusMessage || "Tap the mic once — I'll keep listening until you say “stop”";

  return (
    <MicButton
      listening={listening}
      session={session}
      toggleListening={onMicTap}
      disabled={disabled}
      statusMessage={message}
      stage={shownStage}
      liveText={liveText}
    />
  );
});

export default VoiceInput;
