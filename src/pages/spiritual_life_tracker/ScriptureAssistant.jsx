import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Search, Square, Sparkles, Volume2, VolumeX } from "lucide-react";
import { usePageActive } from "../../context/PageActivity";
import { useScripture } from "../../context/ScriptureContext";
import VoiceInput from "./VoiceInput";
import IntroModal from "./IntroModal";
import VerseCard from "../../component/shared/VerseCard";
import { parseCommand, BOOK_NAME, refBookName } from "../../utils/scriptureCommands";
import { useTTS } from "../../context/TTSContext";
import "./scripture.css";

const refLabel = (v) => `${refBookName(v.book, v.bookName)} ${v.chapter}:${v.verse}`;
const passageLabel = (verses) => {
  if (!verses.length) return "";
  const a = verses[0];
  const b = verses[verses.length - 1];
  const name = refBookName(a.book, a.bookName);
  if (verses.length === 1) return refLabel(a);
  if (a.chapter === b.chapter) return `${name} ${a.chapter}:${a.verse}–${b.verse}`;
  return `${name} ${a.chapter}`;
};

// Always-visible quick tries (good first taps for a new visitor).
const QUICK = ["The Lord is my shepherd", "John 3:16", "Psalm 23", "be strong and of a good courage"];

// Shown in "What can I say?" — tapping one runs it.
const HELP = [
  {
    title: "Find a verse by its words",
    examples: ["for God so loved the world", "the Lord is my shepherd", "be strong and of a good courage"],
    note: "Say as much as you remember — a fragment or a paraphrase is enough.",
  },
  {
    title: "Go to a reference",
    examples: ["John 3:16", "Psalm 23", "Luke 8 from 4 to 6", "Matthew 5 vs 8 to 9", "1 Corinthians 13:4-7", "chapter 8 of Luke"],
    note: "“verse”, “vs”, “v”, “from”, “to”, “through” and spoken numbers all work. Small misspellings are fine.",
  },
  {
    title: "Move around",
    examples: ["next", "previous", "next chapter", "verse 5", "vs 4 to 6"],
    note: "Works from the verse you're on.",
  },
  {
    title: "Hands-free",
    examples: ["read it again"],
    note: "Tap the mic once and keep talking — it listens again after each verse. Say “stop”, “that's all” or “thank you” to switch it off. Tap the mic to interrupt a reading.",
  },
];

// ---------- worker client ----------
function useScriptureWorker() {
  const workerRef = useRef(null);
  const pending = useRef(new Map());
  const seq = useRef(0);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const readyRef = useRef(null);

  if (!readyRef.current) {
    let resolve;
    readyRef.current = { promise: new Promise((r) => (resolve = r)), resolve };
  }

  useEffect(() => {
    const worker = new Worker(new URL("../../workers/scriptureSearch.worker.js", import.meta.url), { type: "module" });
    workerRef.current = worker;
    worker.onmessage = (e) => {
      const { type, id, ok, result, error } = e.data || {};
      if (type === "ready") {
        setReady(true);
        readyRef.current.resolve();
        return;
      }
      const p = pending.current.get(id);
      if (!p) return;
      pending.current.delete(id);
      ok ? p.resolve(result) : p.reject(new Error(error));
    };
    worker.onerror = (err) => {
      console.error("Scripture worker failed:", err);
      setFailed(true);
      pending.current.forEach((p) => p.reject(new Error("worker failed")));
      pending.current.clear();
    };
    return () => worker.terminate();
  }, []);

  const request = useCallback(async (type, payload) => {
    await readyRef.current.promise;
    const id = ++seq.current;
    return new Promise((resolve, reject) => {
      pending.current.set(id, { resolve, reject });
      workerRef.current.postMessage({ id, type, payload });
    });
  }, []);

  return { ready, failed, request };
}

// ---------- page ----------
export default function ScriptureAssistant() {
  const { ready, failed, request } = useScriptureWorker();
  const { startSpeaking, stopSpeaking } = useTTS();
  const pageActive = usePageActive();
  const { claimBibleTool, updateBibleTool, isBibleToolActive, setGuidanceModalOpen } = useScripture();

  const [text, setText] = useState("");
  const [results, setResults] = useState([]);
  const [voiceState, setVoiceState] = useState({ session: false, stage: "idle", liveText: "", unsupported: false });
  const [heading, setHeading] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(null); // null | "searching" | "speaking"
  const [speakingId, setSpeakingId] = useState(null);
  // "Read results aloud" — off means voice searches show results silently for
  // the rest of this browser session (tapping a verse's play button still reads it).
  const READ_KEY = "sa_auto_read";
  const [autoRead, setAutoReadState] = useState(() => {
    try { return sessionStorage.getItem(READ_KEY) !== "off"; } catch { return true; }
  });
  const autoReadRef = useRef(autoRead);
  autoReadRef.current = autoRead;
  const setAutoRead = useCallback((on) => {
    setAutoReadState(on);
    try { sessionStorage.setItem(READ_KEY, on ? "on" : "off"); } catch { /* ignore */ }
  }, []);
  const [showIntro, setShowIntro] = useState(() => {
    try {
      return !localStorage.getItem("SpringsCircleSeenIntro_v2");
    } catch {
      return false;
    }
  });

  useLayoutEffect(() => {
    setGuidanceModalOpen("voice-bible-intro", showIntro && pageActive);
  }, [setGuidanceModalOpen, showIntro, pageActive]);

  useEffect(() => () => setGuidanceModalOpen("voice-bible-intro", false), [setGuidanceModalOpen]);

  const currentRef = useRef(null); // verse the user is "on", for next/previous/verse N
  const [currentId, setCurrentId] = useState(null);
  const utteranceRef = useRef(null);
  const inputRef = useRef(null);
  const voiceRef = useRef(null);
  const resultsTopRef = useRef(null);

  // ---------- reading aloud ----------
  const stopReading = useCallback(() => {
    utteranceRef.current = null;
    stopSpeaking(); // also cancels speechSynthesis
    setSpeakingId(null);
    setBusy((b) => (b === "speaking" ? null : b));
  }, [stopSpeaking]);

  const stopAssistantSession = useCallback(() => {
    voiceRef.current?.stop?.();
    stopReading();
  }, [stopReading]);

  const toggleAssistantMic = useCallback(() => {
    voiceRef.current?.toggle?.();
  }, []);

  useEffect(() => {
    if (!pageActive) return;
    claimBibleTool(
      "voice",
      { route: "/scriptures", reference: "Voice Bible search", verseText: "Tap the mic to find a passage" },
      { stop: stopAssistantSession, toggleMic: toggleAssistantMic }
    );
  }, [pageActive, claimBibleTool, stopAssistantSession, toggleAssistantMic]);

  const readVerse = useCallback((verse) => {
    if (!verse || !window.speechSynthesis || !isBibleToolActive("voice")) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(`${refLabel(verse)}. ${verse.text}`);
    u.lang = "en-US";
    u.rate = 0.95;
    const done = () => {
      if (utteranceRef.current !== u) return; // replaced by a newer one
      utteranceRef.current = null;
      stopSpeaking();
      setSpeakingId(null);
      setBusy((b) => (b === "speaking" ? null : b));
    };
    u.onend = done;
    u.onerror = done;
    utteranceRef.current = u;
    startSpeaking();
    setSpeakingId(verse.id);
    setBusy("speaking");
    window.speechSynthesis.speak(u);
  }, [startSpeaking, stopSpeaking, isBibleToolActive]);

  const toggleRead = useCallback((verse) => {
    if (speakingId === verse.id) stopReading();
    else readVerse(verse);
  }, [speakingId, readVerse, stopReading]);

  useEffect(() => () => window.speechSynthesis?.cancel(), []);

  // ---------- showing results ----------
  const show = useCallback((verses, { title, focus, read }) => {
    setResults(verses);
    setHeading(title || "");
    const target = focus || verses[0] || null;
    currentRef.current = target;
    setCurrentId(target?.id ?? null);
    requestAnimationFrame(() => resultsTopRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
    if (read && target && autoReadRef.current) readVerse(target);
  }, [readVerse]);

  // ---------- the assistant ----------
  const handle = useCallback(async (input, { spoken = false } = {}) => {
    const cmd = parseCommand(input);
    if (cmd.type === "none") return;
    const cur = currentRef.current;
    const needCurrent = () => {
      setStatus("Find a verse first, then you can say “next”, “previous” or “verse 5”.");
    };

    if (cmd.type === "stop") return stopReading();
    if (cmd.type === "repeat") {
      if (!cur) return needCurrent();
      return readVerse(cur);
    }

    setBusy("searching");
    setStatus("");
    try {
      if (cmd.type === "step") {
        if (!cur) return needCurrent();
        const v = await request("step", { book: cur.book, chapter: cur.chapter, verse: cur.verse, delta: cmd.delta });
        if (!v) return setStatus(cmd.delta > 0 ? "That's the last verse of the Bible." : "That's the first verse of the Bible.");
        return show([v], { title: refLabel(v), read: spoken });
      }

      if (cmd.type === "chapterStep") {
        if (!cur) return needCurrent();
        const verses = await request("chapterStep", { book: cur.book, chapter: cur.chapter, delta: cmd.delta });
        if (!verses.length) return setStatus("There's no chapter there.");
        return show(verses, { title: passageLabel(verses), read: spoken });
      }

      let book, chapter, from, to;
      if (cmd.type === "relative") {
        if (!cur) return needCurrent();
        book = cur.book;
        chapter = cmd.chapter ?? cur.chapter;
        from = cmd.verse;
        to = cmd.endVerse ?? cmd.verse;
      } else if (cmd.type === "reference") {
        ({ book, chapter } = cmd);
        from = cmd.verse;
        to = cmd.endVerse ?? cmd.verse;
      }

      if (book) {
        const name = refBookName(book);
        const chapterVerses = await request("passage", { book, chapter });
        if (!chapterVerses.length) return setStatus(`${name} doesn't have a chapter ${chapter}.`);
        if (from) {
          const range = chapterVerses.filter((v) => v.verse >= from && v.verse <= to);
          if (!range.length) return setStatus(`${name} ${chapter} has ${chapterVerses.length} verses — there's no verse ${from}.`);
          return show(range, { title: passageLabel(range), read: spoken });
        }
        return show(chapterVerses, { title: `${name} ${chapter}`, read: spoken });
      }

      // Free text: a quote, a paraphrase, or what's on the user's heart.
      const found = await request("search", { query: cmd.query, limit: 5 });
      if (!found.length) {
        setResults([]);
        setHeading("");
        return setStatus("No verses matched. Try a few more words of the verse, or a reference like “John 3:16”.");
      }
      show(found, { title: found.length > 1 ? "Closest matches" : "Best match", read: spoken });
    } catch (err) {
      console.error("Scripture Assistant error:", err);
      setStatus("Something went wrong searching the Bible. Please reload the page.");
    } finally {
      setBusy((b) => (b === "searching" ? null : b));
    }
  }, [request, readVerse, show, stopReading]);

  // ---------- typed input ----------
  const submitTyped = () => {
    const q = text.trim();
    if (!q || busy === "searching") return;
    handle(q);
  };

  const autoGrow = () => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  };
  useEffect(autoGrow, [text]);

  const runExample = (ex) => {
    setText(ex);
    handle(ex);
  };

  const isError = /wrong|reload/i.test(status);
  const contextVerse = results.find((verse) => verse.id === currentId) || results[0] || null;
  const contextReference = contextVerse ? refLabel(contextVerse) : "Voice Bible search";

  useEffect(() => {
    updateBibleTool("voice", {
      route: "/scriptures",
      reference: contextReference,
      verseText: contextVerse?.text || (voiceState.session ? "Listening for a verse…" : "Tap the mic to find a passage"),
      isSpeaking: busy === "speaking",
      isListening: voiceState.stage === "listening",
      voiceSession: voiceState.session,
      voiceStage: voiceState.stage,
      voiceLiveText: voiceState.liveText,
      voiceUnsupported: voiceState.unsupported || failed,
    });
  }, [
    updateBibleTool,
    pageActive,
    contextReference,
    contextVerse?.text,
    busy,
    voiceState.session,
    voiceState.stage,
    voiceState.liveText,
    voiceState.unsupported,
    failed,
  ]);

  return (
    <div className="sa-page">
      {showIntro && (
        <IntroModal
          onComplete={() => {
            try {
              localStorage.setItem("SpringsCircleSeenIntro_v2", "true");
            } catch {
              /* ignore */
            }
            setShowIntro(false);
          }}
        />
      )}

      <div className="sa-wrap">
        <header className="sa-header">
          <span className="sa-eyebrow"><Sparkles size={12} /> Voice Bible · KJV</span>
          <h1 className="sa-title">Speak, and find <em>the Word</em></h1>
          <p className="sa-subtitle">
            Say a verse you half-remember, a reference like “Psalm 23”, or what's on your heart.
          </p>
        </header>

        <VoiceInput
          ref={voiceRef}
          busy={busy}
          disabled={failed}
          statusMessage={!ready ? "Opening the Bible…" : undefined}
          onBeforeListen={stopReading}
          onLiveText={setText}
          onStateChange={setVoiceState}
          onTranscript={(spokenText) => {
            setText(spokenText);
            return handle(spokenText, { spoken: true });
          }}
        />

        <div className="sa-autoread">
          <button
            type="button"
            role="switch"
            aria-checked={autoRead}
            className={`sa-autoread-btn${autoRead ? "" : " is-off"}`}
            onClick={() => {
              if (autoRead) stopReading();
              setAutoRead(!autoRead);
            }}
          >
            {autoRead ? <Volume2 size={15} /> : <VolumeX size={15} />}
            <span>{autoRead ? "Reading results aloud" : "Reading aloud is off for this session"}</span>
            <span className="sa-autoread-pill">{autoRead ? "Turn off" : "Turn on"}</span>
          </button>
        </div>

        {/* Typed input */}
        <form
          className="sa-search"
          onSubmit={(e) => {
            e.preventDefault();
            submitTyped();
          }}
        >
          <label htmlFor="scripture-query" className="sr-only">Search scripture</label>
          <textarea
            id="scripture-query"
            ref={inputRef}
            rows={1}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                submitTyped();
              }
            }}
            placeholder="Or type: “for God so loved the world”, “Romans 8:28”…"
          />
          <button type="submit" disabled={!text.trim() || busy === "searching" || failed}>
            <Search size={17} />
            <span>Search</span>
          </button>
        </form>

        <div className="sa-try">
          <span className="sa-try-label">Try saying</span>
          <div className="sa-chips">
            {QUICK.map((ex) => (
              <button key={ex} type="button" className="sa-chip" onClick={() => runExample(ex)}>“{ex}”</button>
            ))}
          </div>
        </div>

        <details className="sa-help">
          <summary>
            What else can I say?
            <span className="sa-help-toggle" />
          </summary>
          <div className="sa-help-grid">
            {HELP.map((group) => (
              <div key={group.title}>
                <h3>{group.title}</h3>
                <div className="sa-chips">
                  {group.examples.map((ex) => (
                    <button key={ex} type="button" className="sa-chip" onClick={() => runExample(ex)}>{ex}</button>
                  ))}
                </div>
                {group.note && <p>{group.note}</p>}
              </div>
            ))}
          </div>
        </details>

        {failed && (
          <p className="sa-message is-error" style={{ marginTop: 18 }}>
            The Bible search couldn't start in this browser. Please reload the page.
          </p>
        )}

        {/* Results */}
        <section ref={resultsTopRef} className="sa-results" aria-live="polite">
          {heading && results.length > 0 && (
            <div className="sa-results-head">
              <h2 className="sa-results-title">{heading}</h2>
              {busy === "speaking" && (
                <div className="sa-stop-group">
                  <button type="button" className="sa-stop" onClick={stopReading}>
                    <Square size={11} fill="currentColor" /> Stop reading
                  </button>
                  <button
                    type="button"
                    className="sa-stop sa-stop-mute"
                    onClick={() => { stopReading(); setAutoRead(false); }}
                    title="Stop, and don't read results aloud again this session"
                  >
                    <VolumeX size={12} /> Stop &amp; don’t read again
                  </button>
                </div>
              )}
            </div>
          )}

          {status && ready && <p className={`sa-message ${isError ? "is-error" : ""}`}>{status}</p>}

          {results.length > 0 ? (
            <>
              <div className="sa-list">
                {results.map((v, i) => (
                  <VerseCard
                    key={v.id}
                    index={i}
                    verse={v}
                    active={v.id === currentId && results.length > 1}
                    isPlaying={speakingId === v.id}
                    onToggleSpeak={toggleRead}
                  />
                ))}
              </div>
              <p className="sa-hint">
                Say <b>“next”</b>, <b>“previous”</b>, <b>“next chapter”</b> or <b>“read it again”</b>.
              </p>
            </>
          ) : (
            !status && (
              <div className="sa-empty">
                <blockquote>Thy word is a lamp unto my feet, and a light unto my path.</blockquote>
                <cite>Psalm 119:105</cite>
              </div>
            )
          )}
        </section>
      </div>
    </div>
  );
}
