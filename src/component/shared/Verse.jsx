// Verse.jsx — one verse in the Bible reader (chapter view, search results, or "verses for you").
// KJV translator-supplied words render in italics, as in a printed King James Bible.
// Margin notes ("Heb. expansion") are available behind a small toggle.

import { useState } from "react";
import axiosBase from "../../utils/axiosBase";
import useVerseVisibility from "../../hooks/useVerseVisibility";

export default function Verse({ verse, isChapterVerse, handleVerseSeen }) {
  const [selectedText, setSelectedText] = useState("");
  const [saved, setSaved] = useState(false);
  const [showNotes, setShowNotes] = useState(false);

  const safeBookId = verse.book.replace(/\s+/g, "-").toLowerCase();
  const domId = `v-${safeBookId}-${verse.chapter}-${verse.verse}`;

  const ref = useVerseVisibility(
    () => {
      if (isChapterVerse) document.getElementById(domId)?.classList.add("verse-visible");
    },
    (timeSpent) => {
      if (isChapterVerse) {
        document.getElementById(domId)?.classList.remove("verse-visible");
        handleVerseSeen(verse, timeSpent);
      }
    }
  );

  const segments = verse.segments?.length ? verse.segments : [{ t: verse.text, italic: false }];
  const notes = verse.notes || [];

  const handleMouseUp = () => {
    const selection = window.getSelection().toString().trim();
    setSelectedText(selection);
    setSaved(false);
  };

  const handleSaveHighlight = async (e) => {
    e.stopPropagation();
    if (!selectedText) return;
    try {
      await axiosBase.post("/api/user/highlight", {
        verse: { book: verse.book, chapter: verse.chapter, verse: verse.verse, text: selectedText },
      });
      setSaved(true);
      setTimeout(() => { setSelectedText(""); setSaved(false); }, 1600);
    } catch (err) {
      console.error("Error saving highlight:", err);
    }
  };

  const handleOpenInChapter = () => {
    if (isChapterVerse) return;
    window.dispatchEvent(
      new CustomEvent("go-to-verse", {
        detail: { book: verse.book, chapter: verse.chapter, verse: verse.verse },
      })
    );
  };

  const body = (
    <>
      {segments.map((s, i) =>
        s.italic ? (
          <em key={i} className="br-supplied" title="Word supplied by the KJV translators">{s.t}</em>
        ) : (
          <span key={i}>{s.t}</span>
        )
      )}
      {notes.length > 0 && (
        <button
          type="button"
          className={`br-note-toggle ${showNotes ? "is-open" : ""}`}
          onClick={(e) => { e.stopPropagation(); setShowNotes((v) => !v); }}
          aria-expanded={showNotes}
          aria-label={`${notes.length} translator's note${notes.length > 1 ? "s" : ""}`}
          title="Translator's note"
        >
          {notes.length > 1 ? `${notes.length} notes` : "note"}
        </button>
      )}
    </>
  );

  return (
    <div
      id={domId}
      ref={isChapterVerse ? ref : null}
      className={`verse-text-paragraph ${isChapterVerse ? "chapter-verse br-verse" : "random-verse br-card"}`}
      onClick={handleOpenInChapter}
      onMouseUp={handleMouseUp}
      role={isChapterVerse ? undefined : "button"}
      tabIndex={isChapterVerse ? undefined : 0}
      onKeyDown={(e) => !isChapterVerse && e.key === "Enter" && handleOpenInChapter()}
    >
      {isChapterVerse ? (
        <p className="br-verse-line">
          <sup className="verse-label br-verse-num">{verse.verse}</sup>
          {body}
        </p>
      ) : (
        <>
          <p className="br-card-text">{body}</p>
          <div className="br-card-ref">
            {verse.book} {verse.chapter}:{verse.verse}
            <span className="br-card-open">Read chapter →</span>
          </div>
        </>
      )}

      {showNotes && notes.length > 0 && (
        <div className="br-notes" onClick={(e) => e.stopPropagation()}>
          {notes.map((n, i) => (
            <div key={i} className="br-note">
              <span className="br-note-term">{n.term}</span> {n.note}
            </div>
          ))}
        </div>
      )}

      {isChapterVerse && verse.colophon && (
        <div className="br-colophon">{verse.colophon}</div>
      )}

      {selectedText && (
        <button type="button" className="br-save-highlight" onClick={handleSaveHighlight}>
          {saved ? "Highlight saved" : "Save highlight"}
        </button>
      )}
    </div>
  );
}
