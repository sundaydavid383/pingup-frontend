import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { X, CornerUpLeft } from "lucide-react";
import { useAudioPlayer } from "../../context/AudioPlayerContext";
import { useExclusiveOverlay } from "../../context/OverlayContext";
import { MOBILE_MAX } from "../../constants/breakpoints";
import VoiceNoteCard from "./VoiceNoteCard";
import "../../styles/voicenotecard.css";

const MAX_W = 272;
const CARD_H = 150;
const MARGIN = 12;

/** Width that actually fits this viewport — a fixed 272px overflowed a
 *  320px phone once the margins were counted. */
const cardWidth = () =>
  Math.max(200, Math.min(MAX_W, (typeof window === "undefined" ? MAX_W : window.innerWidth) - MARGIN * 2));

/**
 * Floating voice-note card.
 *
 * Appears only once the note that is playing has scrolled out of view, so
 * listening survives scrolling the feed. Drag it where you like; "back to
 * post" scrolls (or navigates) to the note it came from; the cross stops
 * playback outright.
 */
export default function GlobalAudioModal() {
  const {
    currentUrl,
    activeInView,
    meta,
    clearAudio,
    scrollToCurrentAudio,
  } = useAudioPlayer();

  const navigate = useNavigate();
  const dragRef = useRef({ active: false, dx: 0, dy: 0 });
  const [pos, setPos] = useState(null);

  // Only when something is playing *and* its card isn't on screen — and only
  // if no other docked player, dialog or call already owns the screen.
  const visible = useExclusiveOverlay(
    "voice-note-pip",
    !!currentUrl && !activeInView,
    clearAudio,
    "dock"
  );

  useEffect(() => {
    if (!visible || pos) return;
    // Clear the bottom nav, which shows at MOBILE_MAX and below.
    const bottomGap = window.innerWidth <= MOBILE_MAX ? 84 : MARGIN;
    setPos({
      x: Math.max(MARGIN, window.innerWidth - cardWidth() - MARGIN),
      y: Math.max(MARGIN, window.innerHeight - CARD_H - bottomGap),
    });
  }, [visible, pos]);

  useEffect(() => { if (!visible) setPos(null); }, [visible]);

  const clamp = useCallback((x, y) => ({
    x: Math.min(Math.max(MARGIN, x), Math.max(MARGIN, window.innerWidth - cardWidth() - MARGIN)),
    y: Math.min(Math.max(MARGIN, y), Math.max(MARGIN, window.innerHeight - CARD_H - MARGIN)),
  }), []);

  useEffect(() => {
    if (!visible) return;
    const onResize = () => setPos((p) => (p ? clamp(p.x, p.y) : p));
    window.addEventListener("resize", onResize);
    window.addEventListener("orientationchange", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("orientationchange", onResize);
    };
  }, [visible, clamp]);

  useEffect(() => {
    if (!visible) return;
    const onKey = (e) => { if (e.key === "Escape") clearAudio(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [visible, clearAudio]);

  if (!visible || !pos) return null;

  /* Dragging: ignore the controls so play/seek still work. */
  const onPointerDown = (e) => {
    if (e.target.closest("button, .vn-bars")) return;
    dragRef.current = { active: true, dx: e.clientX - pos.x, dy: e.clientY - pos.y };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e) => {
    if (!dragRef.current.active) return;
    setPos(clamp(e.clientX - dragRef.current.dx, e.clientY - dragRef.current.dy));
  };
  const onPointerUp = () => { dragRef.current.active = false; };

  const goBack = () => {
    // The card may still be mounted further up the page; if not, open the post.
    if (!scrollToCurrentAudio() && meta?.postId) navigate(`/post/${meta.postId}`);
  };

  return createPortal(
    <div
      className="vn-float"
      style={{ left: pos.x, top: pos.y, width: cardWidth() }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      role="dialog"
      aria-label="Voice note player"
    >
      <div className="vn-float__head">
        <span className="vn-float__eyebrow"><i />Now playing</span>
        <div className="vn-float__actions">
          <button
            type="button"
            className="vn-float__icon"
            onClick={goBack}
            aria-label="Back to the post"
            title="Back to the post"
          >
            <CornerUpLeft size={14} />
          </button>
          <button
            type="button"
            className="vn-float__icon is-danger"
            onClick={clearAudio}
            aria-label="Stop and close"
            title="Stop"
          >
            <X size={14} />
          </button>
        </div>
      </div>

      {meta?.author && (
        <p className="vn-float__who">
          <strong>{meta.author}</strong>{meta.text ? ` · ${meta.text}` : ""}
        </p>
      )}

      {/* The same card as in the feed — one implementation, one look. */}
      <VoiceNoteCard audioUrl={currentUrl} meta={meta} compact detached />
    </div>,
    document.body
  );
}
