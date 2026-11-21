// BibleNavigator — pick a book (grouped by the traditional sections of the
// Bible) and then a chapter. Used by the reader header and the playback bar.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, Search } from "lucide-react";

// Section sizes follow the 66-book Protestant canon order of en_kjv.json.
const SECTIONS = [
  { testament: "old", title: "The Law", count: 5 },
  { testament: "old", title: "History", count: 12 },
  { testament: "old", title: "Poetry & Wisdom", count: 5 },
  { testament: "old", title: "Major Prophets", count: 5 },
  { testament: "old", title: "Minor Prophets", count: 12 },
  { testament: "new", title: "The Gospels", count: 4 },
  { testament: "new", title: "History", count: 1 },
  { testament: "new", title: "Letters of Paul", count: 13 },
  { testament: "new", title: "General Letters", count: 8 },
  { testament: "new", title: "Prophecy", count: 1 },
];

export const OLD_TESTAMENT_COUNT = 39;

/** Group an ordered list of 66 book names into sections. */
export function groupBooks(bookNames = []) {
  let cursor = 0;
  return SECTIONS.map((s) => {
    const books = bookNames.slice(cursor, cursor + s.count);
    cursor += s.count;
    return { ...s, books };
  }).filter((s) => s.books.length);
}

/** Section title for a book, e.g. "Minor Prophets". */
export function sectionOf(bookNames, bookName) {
  const i = bookNames.indexOf(bookName);
  if (i === -1) return "";
  let cursor = 0;
  for (const s of SECTIONS) {
    if (i < cursor + s.count) return s.title;
    cursor += s.count;
  }
  return "";
}

export default function BibleNavigator({
  bookNames,
  chapterCounts,
  currentBook,
  currentChapter,
  onSelect,
  onClose,
}) {
  const currentIndex = bookNames.indexOf(currentBook);
  const [testament, setTestament] = useState(
    currentIndex >= OLD_TESTAMENT_COUNT ? "new" : "old"
  );
  const [book, setBook] = useState(null); // book whose chapters are shown
  const [filter, setFilter] = useState("");
  const filterRef = useRef(null);

  const sections = useMemo(() => groupBooks(bookNames), [bookNames]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      if (book) setBook(null);
      else onClose?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [book, onClose]);

  useEffect(() => {
    // Don't pop the phone keyboard open; focus the filter on larger screens only
    if (!book && window.matchMedia?.("(min-width: 721px)").matches) filterRef.current?.focus();
  }, [book]);

  const q = filter.trim().toLowerCase().replace(/\s+/g, " ");
  const matches = q
    ? bookNames.filter((b) => b.toLowerCase().includes(q) || b.toLowerCase().replace(/\s/g, "").includes(q.replace(/\s/g, "")))
    : null;

  const pickBook = (b) => {
    const n = chapterCounts[b] || 1;
    if (n === 1) onSelect(b, 1); // Obadiah, Philemon, 2–3 John, Jude
    else setBook(b);
  };

  /* ── Chapter step ── */
  if (book) {
    const n = chapterCounts[book] || 1;
    return (
      <div className="bn">
        <div className="bn-head">
          <button type="button" className="bn-back" onClick={() => setBook(null)}>
            <ChevronLeft /> All books
          </button>
          <span className="bn-sub">{sectionOf(bookNames, book)}</span>
        </div>
        <div className="bn-book-title">
          {book}
          <span>{n} chapters</span>
        </div>
        <div className="bn-chapters">
          {Array.from({ length: n }, (_, i) => i + 1).map((c) => (
            <button
              key={c}
              type="button"
              className={`bn-chapter ${book === currentBook && c === currentChapter ? "is-current" : ""}`}
              onClick={() => onSelect(book, c)}
            >
              {c}
            </button>
          ))}
        </div>
      </div>
    );
  }

  /* ── Book step ── */
  return (
    <div className="bn">
      <div className="bn-filter">
        <Search />
        <input
          ref={filterRef}
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Find a book"
          aria-label="Find a book"
          onKeyDown={(e) => {
            if (e.key === "Enter" && matches?.length === 1) pickBook(matches[0]);
          }}
        />
      </div>

      {matches ? (
        <div className="bn-scroll">
          {matches.length === 0 ? (
            <p className="bn-empty">No book matches “{filter}”.</p>
          ) : (
            <div className="bn-books">
              {matches.map((b) => (
                <button
                  key={b}
                  type="button"
                  className={`bn-book ${b === currentBook ? "is-current" : ""}`}
                  onClick={() => pickBook(b)}
                >
                  {b}
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <>
          <div className="bn-tabs" role="tablist">
            {[["old", "Old Testament"], ["new", "New Testament"]].map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={testament === key}
                className={`bn-tab ${testament === key ? "is-active" : ""}`}
                onClick={() => setTestament(key)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="bn-scroll">
            {sections
              .filter((s) => s.testament === testament)
              .map((s) => (
                <div key={s.title + s.testament} className="bn-section">
                  <div className="bn-section-title">{s.title}</div>
                  <div className="bn-books">
                    {s.books.map((b) => (
                      <button
                        key={b}
                        type="button"
                        className={`bn-book ${b === currentBook ? "is-current" : ""}`}
                        onClick={() => pickBook(b)}
                      >
                        {b}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
          </div>
        </>
      )}
    </div>
  );
}
