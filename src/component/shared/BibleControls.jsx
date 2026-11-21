// BibleControls.jsx — the reader's bottom bar.
// Navigation (previous / book & chapter / next), read-aloud (play, stop, verse
// position) and listening settings (speed, music volume, background mood).
// Sits in normal page flow with position: sticky, so it always starts at the
// edge of the content area and never slides under the app sidebar.
import React, { useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  BookOpen,
  Play,
  Pause,
  Square,
  Loader2,
  Gauge,
  Volume2,
  Music,
} from "lucide-react";
import MoodSelector from "./MoodSelector";
import BibleNavigator from "./BibleNavigator";
import { useMoodStore } from "../../store/MoodStore";

const SPEEDS = [0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.1, 1.25, 1.5];

export default function BibleControls({
  // navigation
  bookName,
  chapter,
  bookNames = [],
  chapterCounts = {},
  onSelectChapter,
  onPrev,
  onNext,
  prevLabel,
  nextLabel,
  // read-aloud
  ttsRef,
  ttsState = { speaking: false, loading: false, index: -1 },
  ttsSpeed,
  setTtsSpeed,
  // verse position
  verseCount = 0,
  currentVerse = 1,
  onJumpToVerse,
}) {
  const { volume, setVolume } = useMoodStore();
  const [open, setOpen] = useState(null); // "nav" | "speed" | "volume" | "mood" | null
  const [dragVerse, setDragVerse] = useState(null);
  const barRef = useRef(null);

  // Close popovers on outside click / Escape
  useEffect(() => {
    if (!open) return;
    const onDown = (e) => { if (barRef.current && !barRef.current.contains(e.target)) setOpen(null); };
    const onKey = (e) => { if (e.key === "Escape" && open !== "nav") setOpen(null); };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // Close the navigator when the chapter changes
  useEffect(() => { setOpen((o) => (o === "nav" ? null : o)); }, [bookName, chapter]);

  const toggle = (name) => setOpen((o) => (o === name ? null : name));

  const isActive = ttsState.speaking || ttsState.loading;
  const readingVerse = ttsState.index >= 0 ? ttsState.index + 1 : null;
  const shownVerse = Math.min(
    Math.max(1, dragVerse ?? (isActive && readingVerse ? readingVerse : currentVerse)),
    Math.max(1, verseCount)
  );
  const fill = verseCount > 1 ? ((shownVerse - 1) / (verseCount - 1)) * 100 : 0;

  const commitVerse = () => {
    if (dragVerse == null) return;
    onJumpToVerse?.(dragVerse);
    if (isActive) ttsRef?.current?.playFromVerse(dragVerse - 1);
    setDragVerse(null);
  };

  const changeSpeed = (val) => {
    setTtsSpeed(val);
    ttsRef?.current?.pauseForSpeedChange(val);
  };

  return (
    <div className="bc" ref={barRef} role="region" aria-label="Reading controls">
      <div className="bc-inner">
        {/* ── Navigation ── */}
        <div className="bc-nav">
          <button
            type="button"
            className="bc-icon"
            onClick={onPrev}
            disabled={!prevLabel}
            aria-label={prevLabel ? `Previous: ${prevLabel}` : "Previous chapter"}
            title={prevLabel ? `Previous: ${prevLabel}` : undefined}
          >
            <ChevronLeft />
          </button>

          <div className="bc-pop-wrap">
            <button
              type="button"
              className={`bc-ref ${open === "nav" ? "is-open" : ""}`}
              onClick={() => toggle("nav")}
              aria-expanded={open === "nav"}
              aria-label="Choose book and chapter"
            >
              <BookOpen />
              <span className="bc-ref-text">{bookName} {chapter}</span>
              <ChevronUp className="bc-ref-chev" />
            </button>
            {open === "nav" && (
              <div className="bc-pop bc-pop--nav">
                <BibleNavigator
                  bookNames={bookNames}
                  chapterCounts={chapterCounts}
                  currentBook={bookName}
                  currentChapter={chapter}
                  onSelect={(b, c) => { setOpen(null); onSelectChapter?.(b, c); }}
                  onClose={() => setOpen(null)}
                />
              </div>
            )}
          </div>

          <button
            type="button"
            className="bc-icon"
            onClick={onNext}
            disabled={!nextLabel}
            aria-label={nextLabel ? `Next: ${nextLabel}` : "Next chapter"}
            title={nextLabel ? `Next: ${nextLabel}` : undefined}
          >
            <ChevronRight />
          </button>
        </div>

        {/* ── Read aloud + verse position ── */}
        <div className="bc-play">
          <button
            type="button"
            className="bc-play-btn"
            onClick={() => ttsRef?.current?.toggle()}
            aria-label={ttsState.speaking ? "Pause reading" : "Read aloud"}
            title={ttsState.speaking ? "Pause" : "Read aloud"}
          >
            {ttsState.loading ? <Loader2 className="bc-spin" /> : ttsState.speaking ? <Pause /> : <Play />}
          </button>

          {(isActive || readingVerse) && (
            <button
              type="button"
              className="bc-icon bc-stop"
              onClick={() => ttsRef?.current?.stop()}
              aria-label="Stop reading"
              title="Stop"
            >
              <Square />
            </button>
          )}

          <div className="bc-track">
            <input
              type="range"
              min={1}
              max={Math.max(1, verseCount)}
              step={1}
              value={shownVerse}
              disabled={verseCount < 2}
              onChange={(e) => setDragVerse(Number(e.target.value))}
              onMouseUp={commitVerse}
              onTouchEnd={commitVerse}
              onKeyUp={commitVerse}
              onBlur={commitVerse}
              style={{ "--fill": `${fill}%` }}
              aria-label="Verse position"
              aria-valuetext={`Verse ${shownVerse} of ${verseCount}`}
            />
            <span className="bc-track-label">
              {isActive && !dragVerse ? "Reading " : ""}Verse {shownVerse}
              <span className="bc-track-of"> of {verseCount}</span>
            </span>
          </div>
        </div>

        {/* ── Listening settings ── */}
        <div className="bc-settings">
          <div className="bc-pop-wrap">
            <button
              type="button"
              className={`bc-chip ${open === "speed" ? "is-open" : ""}`}
              onClick={() => toggle("speed")}
              aria-label="Reading speed"
              title="Reading speed"
            >
              <Gauge /> <span>{ttsSpeed}×</span>
            </button>
            {open === "speed" && (
              <div className="bc-pop bc-pop--right">
                <div className="bc-pop-label">Reading speed</div>
                <div className="bc-speeds">
                  {SPEEDS.map((s) => (
                    <button
                      key={s}
                      type="button"
                      className={`bc-speed ${Math.abs(s - ttsSpeed) < 0.001 ? "is-current" : ""}`}
                      onClick={() => changeSpeed(s)}
                    >
                      {s}×
                    </button>
                  ))}
                </div>
                <p className="bc-pop-hint">0.7× is a calm reading pace. Changing speed pauses reading.</p>
              </div>
            )}
          </div>

          <div className="bc-pop-wrap">
            <button
              type="button"
              className={`bc-chip bc-chip--icon ${open === "volume" ? "is-open" : ""}`}
              onClick={() => toggle("volume")}
              aria-label="Music volume"
              title="Music volume"
            >
              <Volume2 />
            </button>
            {open === "volume" && (
              <div className="bc-pop bc-pop--right">
                <div className="bc-pop-label">Background music volume</div>
                <div className="bc-volume">
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.01"
                    value={volume}
                    onChange={(e) => setVolume(Number(e.target.value))}
                    style={{ "--fill": `${volume * 100}%` }}
                    aria-label="Background music volume"
                  />
                  <span>{Math.round(volume * 100)}%</span>
                </div>
              </div>
            )}
          </div>

          <div className="bc-pop-wrap">
            <button
              type="button"
              className={`bc-chip bc-chip--icon ${open === "mood" ? "is-open" : ""}`}
              onClick={() => toggle("mood")}
              aria-label="Background music"
              title="Background music"
            >
              <Music />
            </button>
            {open === "mood" && (
              <div className="bc-pop bc-pop--right bc-pop--mood">
                <MoodSelector moodVolume={volume} setMoodVolume={setVolume} />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
