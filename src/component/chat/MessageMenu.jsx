import React, { useEffect, useLayoutEffect, useRef, useState, useCallback } from "react";
import {
  Reply,
  Copy,
  Pencil,
  Trash2,
  Forward,
  Info,
  Download,
} from "lucide-react";
import { REACTION_CHOICES, isTempId } from "../../utils/chatFormat";

const EDIT_WINDOW_MS = 15 * 60 * 1000; // mirrors the server's rule

/**
 * Actions for one message: a reaction strip plus the action list.
 *
 * Replaces the previous centre-of-screen modal, which covered the message
 * it referred to and had its own gradient header. This anchors to the
 * message on desktop and becomes a bottom sheet on mobile.
 *
 * It only offers what is actually available: Edit appears only for your
 * own text message inside the edit window, Copy only when there is text,
 * Save only for media. Nothing here is a placeholder.
 */
export default function MessageMenu({
  message,
  anchorEl,
  sentByMe,
  myReaction,
  onClose,
  onReply,
  onCopy,
  onEdit,
  onForward,
  onDelete,
  onReact,
  onInfo,
}) {
  const ref = useRef(null);
  const [pos, setPos] = useState(null);
  const isMobile =
    typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches;

  // Position next to the message, flipped and clamped to stay on screen.
  useLayoutEffect(() => {
    if (isMobile || !anchorEl || !ref.current) return;
    const a = anchorEl.getBoundingClientRect();
    const m = ref.current.getBoundingClientRect();
    const margin = 8;

    let top = a.bottom + 6;
    if (top + m.height > window.innerHeight - margin) {
      top = Math.max(margin, a.top - m.height - 6);
    }
    let left = sentByMe ? a.right - m.width : a.left;
    left = Math.min(Math.max(margin, left), window.innerWidth - m.width - margin);

    setPos({ top, left });
  }, [anchorEl, sentByMe, isMobile]);

  // Dismiss on outside click, Escape, or any scroll that moves the anchor.
  useEffect(() => {
    const onDown = (e) => {
      if (ref.current && !ref.current.contains(e.target)) onClose();
    };
    const onKey = (e) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", onClose);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onClose);
    };
  }, [onClose]);

  // Move focus in so the menu is keyboard-operable, and the first Tab
  // lands inside rather than behind it.
  useEffect(() => {
    ref.current?.querySelector("button")?.focus();
  }, []);

  const run = useCallback(
    (fn) => (e) => {
      e?.stopPropagation();
      fn?.();
      onClose();
    },
    [onClose]
  );

  const type = message.message_type || "text";
  const pending = isTempId(message._id);
  const hasText = Boolean(message.text?.trim());
  const hasMedia = ["image", "audio", "video", "file"].includes(type) && message.media_url;
  const withinEditWindow =
    Date.now() - new Date(message.createdAt).getTime() < EDIT_WINDOW_MS;

  // A message that has not reached the server yet can only be retried or
  // dropped — reacting to or editing it would have nothing to address.
  const canReact = !pending && !message.failed;
  const canEdit = sentByMe && type === "text" && withinEditWindow && !pending;

  return (
    <>
      <div
        style={{ position: "fixed", inset: 0, zIndex: 55 }}
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        ref={ref}
        role="menu"
        aria-label="Message actions"
        className={`cv-pop${isMobile ? " is-sheet" : ""}`}
        style={
          isMobile
            ? undefined
            : { top: pos?.top ?? -9999, left: pos?.left ?? -9999, minWidth: 212 }
        }
      >
        {canReact && (
          <>
            <div className="cv-react-row">
              {REACTION_CHOICES.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  role="menuitem"
                  className={`cv-react-btn${myReaction === emoji ? " is-mine" : ""}`}
                  onClick={run(() => onReact?.(message, emoji))}
                  aria-label={`React ${emoji}`}
                >
                  <span aria-hidden="true">{emoji}</span>
                </button>
              ))}
            </div>
            <div className="cv-pop-sep" />
          </>
        )}

        <button type="button" role="menuitem" className="cv-pop-item" onClick={run(() => onReply?.(message))}>
          <Reply size={16} /> Reply
        </button>

        {hasText && (
          <button type="button" role="menuitem" className="cv-pop-item" onClick={run(() => onCopy?.(message))}>
            <Copy size={16} /> Copy text
          </button>
        )}

        {canEdit && (
          <button type="button" role="menuitem" className="cv-pop-item" onClick={run(() => onEdit?.(message))}>
            <Pencil size={16} /> Edit
          </button>
        )}

        {!pending && (
          <button type="button" role="menuitem" className="cv-pop-item" onClick={run(() => onForward?.(message))}>
            <Forward size={16} /> Forward
          </button>
        )}

        {hasMedia && (
          <a
            role="menuitem"
            className="cv-pop-item"
            href={message.media_url}
            target="_blank"
            rel="noopener noreferrer"
            download={message.media_meta?.name || undefined}
            onClick={onClose}
          >
            <Download size={16} /> Save
          </a>
        )}

        {sentByMe && !pending && (
          <button type="button" role="menuitem" className="cv-pop-item" onClick={run(() => onInfo?.(message))}>
            <Info size={16} /> Message info
          </button>
        )}

        <div className="cv-pop-sep" />

        <button
          type="button"
          role="menuitem"
          className="cv-pop-item is-danger"
          onClick={run(() => onDelete?.(message))}
        >
          <Trash2 size={16} /> Delete
        </button>
      </div>
    </>
  );
}
