import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { ArrowLeft, X, Search as SearchIcon, Loader2, SearchX } from "lucide-react";
import axiosBase from "../../utils/axiosBase";
import { messagePreview } from "../../utils/chatFormat";
import moment from "moment";

/** Split text on a query so the match can be marked, without using HTML. */
const markup = (text, query) => {
  if (!text || !query) return text;
  const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return text.split(new RegExp(`(${escaped})`, "gi")).map((part, i) =>
    part.toLowerCase() === query.toLowerCase() ? <mark key={i}>{part}</mark> : part
  );
};

/**
 * Search within a conversation.
 *
 * The old implementation filtered the ~50 messages held in memory, so
 * anything older than the current page was invisible. This queries the
 * server, which searches the whole conversation, and jumping to a result
 * loads the window around it rather than hoping the node is mounted.
 */
export default function ChatSearch({ chatId, myId, otherName, onJump, onClose }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [total, setTotal] = useState(0);
  const [state, setState] = useState("idle"); // idle | loading | done | error
  const inputRef = useRef(null);
  const requestRef = useRef(0);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  /* Debounced server search. Each request carries a sequence number so a
     slow earlier response cannot overwrite a newer one. */
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      setTotal(0);
      setState("idle");
      return undefined;
    }
    if (!chatId) return undefined;

    setState("loading");
    const seq = ++requestRef.current;
    const timer = setTimeout(async () => {
      try {
        const { data } = await axiosBase.get(`/api/chat/${chatId}/search`, {
          params: { q, limit: 40 },
        });
        if (seq !== requestRef.current) return;
        setResults(Array.isArray(data?.results) ? data.results : []);
        setTotal(Number(data?.total) || 0);
        setState("done");
      } catch (err) {
        if (seq !== requestRef.current) return;
        console.error("Message search failed:", err);
        setState("error");
      }
    }, 280);

    return () => clearTimeout(timer);
  }, [query, chatId]);

  const trimmed = query.trim();

  const body = useMemo(() => {
    if (state === "loading" && !results.length) {
      return (
        <div className="cv-state">
          <Loader2 size={22} style={{ animation: "spin 1s linear infinite", color: "var(--pro-muted)" }} />
        </div>
      );
    }
    if (state === "error") {
      return (
        <div className="cv-state">
          <div className="cv-state-icon"><SearchX size={22} /></div>
          <h2>Search didn&rsquo;t work</h2>
          <p>Check your connection and try again.</p>
        </div>
      );
    }
    if (trimmed.length < 2) {
      return (
        <div className="cv-state">
          <div className="cv-state-icon"><SearchIcon size={22} /></div>
          <h2>Search this conversation</h2>
          <p>Type at least two characters to find a message.</p>
        </div>
      );
    }
    if (!results.length) {
      return (
        <div className="cv-state">
          <div className="cv-state-icon"><SearchX size={22} /></div>
          <h2>No messages found</h2>
          <p>Nothing in this conversation matches &ldquo;{trimmed}&rdquo;.</p>
        </div>
      );
    }
    return (
      <>
        <div className="cv-search-count">
          {total} {total === 1 ? "message" : "messages"}
          {results.length < total ? ` · showing ${results.length}` : ""}
        </div>
        {results.map((m) => (
          <button
            key={m._id}
            type="button"
            className="cv-search-hit"
            onClick={() => onJump(m)}
          >
            <span className="cv-search-hit-top">
              <span>{String(m.from_user_id) === String(myId) ? "You" : otherName || "Them"}</span>
              <span className="cv-search-hit-when">
                {moment(m.createdAt).calendar(null, {
                  sameDay: "h:mm A",
                  lastDay: "[Yesterday] h:mm A",
                  lastWeek: "ddd h:mm A",
                  sameElse: "D MMM YYYY",
                })}
              </span>
            </span>
            <span className="cv-search-hit-text">
              {markup(m.text || messagePreview(m), trimmed)}
            </span>
          </button>
        ))}
      </>
    );
  }, [state, results, total, trimmed, myId, otherName, onJump]);

  return (
    <div className="cv-search" role="search">
      <div className="cv-search-bar">
        <button type="button" className="cv-icon-btn" onClick={onClose} aria-label="Close search">
          <ArrowLeft size={20} />
        </button>
        <input
          ref={inputRef}
          type="search"
          className="cv-search-input"
          placeholder="Search messages"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search messages in this conversation"
        />
        {query && (
          <button
            type="button"
            className="cv-icon-btn"
            onClick={() => {
              setQuery("");
              inputRef.current?.focus();
            }}
            aria-label="Clear search"
          >
            <X size={18} />
          </button>
        )}
      </div>
      <div className="cv-search-results">{body}</div>
    </div>
  );
}
