import { Play, Pause, Copy, Check, BookOpen } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { refBookName } from "../../utils/scriptureCommands";

// One verse result (styled by pages/spiritual_life_tracker/scripture.css).
// Clicking the card opens the verse in the Bible reader.
const VerseCard = ({ verse, active = false, isPlaying = false, onToggleSpeak, index = 0 }) => {
  const { book, chapter, verse: verseNo, text } = verse;
  const name = refBookName(book, verse.bookName);
  const reference = `${name} ${chapter}:${verseNo}`;
  const [copied, setCopied] = useState(false);
  const navigate = useNavigate();

  const open = () => navigate(`/bible/${book}/${chapter}/${verseNo}`);

  const copy = async (e) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(`“${text}” — ${reference} (KJV)`);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard blocked — nothing to do */
    }
  };

  return (
    <article
      role="link"
      tabIndex={0}
      onClick={open}
      onKeyDown={(e) => (e.key === "Enter" ? open() : null)}
      aria-label={`${reference}. Open in Bible reader`}
      className={`sa-verse ${active ? "is-active" : ""} ${isPlaying ? "is-playing" : ""}`}
      style={{ animationDelay: `${Math.min(index, 6) * 60}ms` }}
    >
      <div className="sa-verse-top">
        <span className="sa-ref">{reference}</span>
        <div className="sa-actions">
          {onToggleSpeak && (
            <button
              type="button"
              className={`sa-icon-btn ${isPlaying ? "is-on" : ""}`}
              onClick={(e) => { e.stopPropagation(); onToggleSpeak(verse); }}
              aria-label={isPlaying ? `Stop reading ${reference}` : `Read ${reference} aloud`}
              title={isPlaying ? "Stop" : "Listen"}
            >
              {isPlaying ? <Pause size={15} /> : <Play size={15} style={{ marginLeft: 2 }} />}
            </button>
          )}
          <button
            type="button"
            className={`sa-icon-btn ${copied ? "is-on" : ""}`}
            onClick={copy}
            aria-label={`Copy ${reference}`}
            title={copied ? "Copied" : "Copy verse"}
          >
            {copied ? <Check size={15} /> : <Copy size={15} />}
          </button>
        </div>
      </div>

      <p className="sa-verse-text">
        <span className="sa-verse-num">{verseNo}</span>
        {text}
      </p>

      <div className="sa-verse-foot">
        {isPlaying ? (
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            <span className="sa-eq" aria-hidden="true"><i /><i /><i /></span> Reading aloud…
          </span>
        ) : <span>King James Version</span>}
        <span className="sa-open" style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
          <BookOpen size={13} /> Open in Bible
        </span>
      </div>
    </article>
  );
};

export default VerseCard;
