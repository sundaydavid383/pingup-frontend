import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { MonitorX } from "lucide-react";
import MicButton from "./MicButton";
import { useTTS } from "../../context/TTSContext";
import { useScripture } from "../../context/ScriptureContext";

// Hands-free voice search using the browser's built-in speech recognition.
//
// One tap starts a SESSION. The session loops on its own:
//   listen → (user pauses) → search → read the verse aloud → listen again …
// The mic is paused while a verse is read aloud, so it never hears itself.
//
// The session ends by itself when the user would expect it to:
//   • they say "stop", "stop listening", "that's all", "thank you", "goodbye"…
//   • nobody speaks for a while (QUIET_STRIKES silent turns in a row)
//   • they switch to another app/tab
//   • they tap the mic
//
// Tapping the mic while a verse is being read stops the reading and listens.

const QUIET_STRIKES = 3;     // ≈ 20s of silence (browsers time out ~6–8s per turn)
const RESTART_DELAY_MS = 350;
// How long the speaker may pause mid-sentence before we treat it as "done".
// The browser's own end-of-speech detection fires after ~1s, which cut people
// off while they were still thinking — so we keep the mic open ourselves.
// This is the WHOLE budget: the search fires 3s after the last word the user
// actually said, not 3s after the engine's last event (see `sameWords`).
const SILENCE_MS = 3000;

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

// Compare two transcripts by their words alone. The engine re-emits what it
// has already sent: Android Chrome resends earlier results in continuous
// mode, and the final result restates the interim one with capitals and
// punctuation added a second or two AFTER the speaker stopped talking. Those
// echoes are not new speech, so they must not restart the silence clock —
// counting them as new words is what stretched the intended 3s pause out to
// roughly 6s before a search actually ran.
const wordsOf = (t) =>
  String(t || "").toLowerCase().replace(/[^a-z0-9\s]/g, "").replace(/\s+/g, " ").trim();
const sameWords = (a, b) => wordsOf(a) === wordsOf(b);

const VoiceInput = forwardRef(({ onTranscript, onLiveText, onBeforeListen, onStateChange, busy, statusMessage, disabled }, ref) => {
  const supported = !!getSpeechRecognition();
  const [unsupported, setUnsupported] = useState(!supported); // also set if the engine fails at runtime
  const [session, setSession] = useState(false);   // hands-free mode on?
  const [stage, setStage] = useState("idle");      // idle | listening | searching | error
  const [note, setNote] = useState("");            // why the session ended, etc.
  const [liveText, setLiveText] = useState("");
  const { speakingRef } = useTTS();
  const { voiceNoteModalOpen } = useScripture();

  const sessionRef = useRef(false);
  sessionRef.current = session;
  const recognitionRef = useRef(null);
  const quietRef = useRef(0);          // consecutive turns with no speech
  const heardOnceRef = useRef(false);  // recognition has worked at least once this page load
  const restartTimer = useRef(null);
  const searchTimer = useRef(null);    // waits out the pause before searching
  const cbRef = useRef({ onTranscript, onLiveText, onBeforeListen, onStateChange });
  cbRef.current = { onTranscript, onLiveText, onBeforeListen, onStateChange };

  // Mute the mic for the session without ending it: the loop keeps the session
  // alive but stops listening, so the user can think/read without tapping stop
  // and start again.
  const [muted, setMuted] = useState(false);
  const mutedRef = useRef(false);
  mutedRef.current = muted;

  useEffect(() => {
    cbRef.current.onStateChange?.({ session, stage, liveText, unsupported });
  }, [session, stage, liveText, unsupported]);



  const endSession = useCallback((message = "") => {
    clearTimeout(restartTimer.current);
    clearTimeout(searchTimer.current);
    setSession(false);
    sessionRef.current = false;
    quietRef.current = 0;
    recognitionRef.current?.abort();
    recognitionRef.current = null;
    setStage("idle");
    setLiveText("");
    setMuted(false);
    setNote(message);
  }, []);

    useEffect(() => {
    if (voiceNoteModalOpen && sessionRef.current) {
      endSession();
    }
  }, [voiceNoteModalOpen, endSession]);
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
    // continuous: the browser keeps listening through short pauses; we decide
    // when the user has finished (SILENCE_MS after their last word).
    recognition.continuous = true;
    recognition.interimResults = true;
    let finalText = "";
    let latest = "";
    let handled = false;
    let silenceTimer = null;
    let lastHeardAt = 0;
    let lastWords = "";
    // Always schedule relative to the last real word, so repeated calls can
    // only ever shorten the remaining wait — never push the deadline out.
    const finishAfterSilence = () => {
      clearTimeout(silenceTimer);
      const remaining = Math.max(0, SILENCE_MS - (Date.now() - lastHeardAt));
      silenceTimer = setTimeout(() => {
        try { recognition.stop(); } catch { /* already stopped */ }
      }, remaining);
    };

    recognition.onresult = (e) => {
      heardOnceRef.current = true;
      // Rebuild from every result each time (not just the new ones): Android
      // Chrome re-sends earlier results in continuous mode, which would
      // otherwise duplicate words.
      let finals = "";
      let interim = "";
      for (let i = 0; i < e.results.length; i++) {
        if (e.results[i].isFinal) finals += e.results[i][0].transcript + " ";
        else interim += e.results[i][0].transcript;
      }
      finalText = finals;
      latest = clean(finalText + interim);
      setLiveText(latest);
      cbRef.current.onLiveText?.(latest);
      // Only genuinely new words reset the 3s clock. An echo of what we
      // already have (a resend, or the final result re-punctuating the
      // interim one) leaves the existing deadline where it is.
      if (latest && !sameWords(latest, lastWords)) {
        lastWords = latest;
        lastHeardAt = Date.now();
        finishAfterSilence();
      }
    };

    recognition.onerror = (e) => {
      clearTimeout(silenceTimer);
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
      clearTimeout(silenceTimer);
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

      // The browser often fires `onend` after only ~1.5s of silence, which cut
      // people off mid-thought. Wait out the REMAINDER of the 3s since the
      // last real word — so the search runs exactly SILENCE_MS after the user
      // stopped speaking whether the engine stopped early or we stopped it.
      const wait = Math.max(0, SILENCE_MS - (Date.now() - (lastHeardAt || Date.now())));
      const run = async () => {
        if (!sessionRef.current) return;
        setStage("searching");
        try {
          await cbRef.current.onTranscript?.(text);
        } finally {
          setLiveText("");
          setStage((s) => (s === "searching" ? "idle" : s)); // loop resumes once reading finishes
        }
      };
      if (wait > 0) {
        setStage("listening"); // keep showing "listening" while we wait out the pause
        clearTimeout(searchTimer.current);
        searchTimer.current = setTimeout(run, wait);
      } else {
        run();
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
  // aloud, we're not muted, and we're not already listening → start the next turn.
  useEffect(() => {
    if (!session || stage !== "idle" || busy || muted) return;
    clearTimeout(restartTimer.current);
    restartTimer.current = setTimeout(listenOnce, RESTART_DELAY_MS);
    return () => clearTimeout(restartTimer.current);
  }, [session, stage, busy, muted, listenOnce]);

  // Switching away from the browser app ends the microphone session.
  useEffect(() => {
    const onHide = () => { if (document.visibilityState === "hidden" && sessionRef.current) endSession(); };
    document.addEventListener("visibilitychange", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      clearTimeout(restartTimer.current);
      clearTimeout(searchTimer.current);
      recognitionRef.current?.abort();
    };
  }, [endSession]);

  // ---------- controls ----------
  const startSession = useCallback(() => {
    if (disabled || unsupported || voiceNoteModalOpen) return;
    cbRef.current.onBeforeListen?.(); // stop any reading
    setNote("");
    quietRef.current = 0;
    setMuted(false);
    setSession(true);
    sessionRef.current = true;
    setStage("idle"); // the loop starts listening
  }, [disabled, unsupported, voiceNoteModalOpen]);

  // Mute/unmute the mic for this session without ending it.
  const toggleMute = useCallback(() => {
    setMuted((m) => {
      const next = !m;
      if (next) {
        // Going quiet: stop any in-flight turn and any pending search.
        clearTimeout(restartTimer.current);
        clearTimeout(searchTimer.current);
        recognitionRef.current?.abort();
        recognitionRef.current = null;
        setLiveText("");
        setStage("idle");
      }
      return next;
    });
  }, []);

  const onMicTap = useCallback(() => {
    if (busy === "speaking") {
      // Interrupt the reading and listen right away.
      cbRef.current.onBeforeListen?.();
      if (!session) startSession();
      else if (muted) toggleMute(); // un-mute so it actually listens
      return;
    }
    if (session) endSession("Mic off. Tap whenever you need me.");
    else startSession();
  }, [busy, endSession, session, startSession, muted, toggleMute]);

  useImperativeHandle(ref, () => ({
    start: startSession,
    stop: () => endSession(),
    cancel: () => endSession(),
    toggle: onMicTap,
    isListening: () => stage === "listening",
  }), [startSession, endSession, stage, onMicTap]);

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
      : muted && session ? "Mic muted for this session — tap the mic to listen again"
        : shownStage === "listening" ? "Listening… speak whenever you're ready"
          : shownStage === "searching" ? "Searching the scriptures…"
            : shownStage === "tts" ? (session ? "Reading aloud — I'll listen again when I finish" : "Reading aloud — tap the mic to speak")
              : session ? "Listening… speak whenever you're ready"
                : note || statusMessage || "Tap the mic once — I'll keep listening until you say “stop”";

  return (
    <MicButton
      listening={listening && !muted}
      session={session}
      muted={muted}
      onToggleMute={toggleMute}
      toggleListening={onMicTap}
      disabled={disabled || voiceNoteModalOpen}
      statusMessage={message}
      stage={shownStage}
      liveText={liveText}
    />
  );
});

export default VoiceInput;
