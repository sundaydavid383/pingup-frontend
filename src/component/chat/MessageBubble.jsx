import React, { memo, useState, useCallback } from "react";
import {
  Check,
  CheckCheck,
  Clock,
  AlertCircle,
  RotateCcw,
  FileText,
  Download,
  Video as VideoIcon,
  ImageOff,
} from "lucide-react";
import AudioMessage from "../shared/AudioMessage";
import {
  splitLinks,
  isSafeHttpUrl,
  isLongMessage,
  truncateMessage,
  formatClock,
  formatBytes,
  messagePreview,
  receiptState,
  summariseReactions,
} from "../../utils/chatFormat";

/* ── Text with clickable links ─────────────────────────────────────────
   Message text was rendered as a flat string, so URLs were dead. This
   builds React nodes from parsed segments — no HTML is ever injected, and
   only http(s) targets become anchors.                                   */
const RichText = memo(function RichText({ text }) {
  const segments = splitLinks(text);
  if (!segments.length) return null;
  return (
    <>
      {segments.map((seg, i) =>
        seg.type === "link" && isSafeHttpUrl(seg.href) ? (
          <a
            key={i}
            href={seg.href}
            className="cv-link"
            target="_blank"
            rel="noopener noreferrer nofollow"
            onClick={(e) => e.stopPropagation()}
          >
            {seg.value}
          </a>
        ) : (
          <React.Fragment key={i}>{seg.value}</React.Fragment>
        )
      )}
    </>
  );
});

/* ── Image with its own load/error state ───────────────────────────────
   Reserves a 4:3 box while loading so the thread does not jump, then
   releases it to the image's real ratio.                                 */
const ChatImage = memo(function ChatImage({ src, alt, onOpen }) {
  const [state, setState] = useState("loading");
  const [bust, setBust] = useState(0);

  if (state === "error") {
    return (
      <div className="cv-image-wrap">
        <div className="cv-media-fallback">
          <ImageOff size={20} />
          <span>Couldn&rsquo;t load image</span>
          <button
            type="button"
            className="cv-more"
            onClick={(e) => {
              e.stopPropagation();
              setState("loading");
              setBust((n) => n + 1);
            }}
          >
            Try again
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={`cv-image-wrap${state === "loading" ? " cv-image-skeleton" : ""}`}>
      <img
        key={bust}
        src={bust ? `${src}${src.includes("?") ? "&" : "?"}r=${bust}` : src}
        alt={alt || ""}
        className="cv-image"
        loading="lazy"
        decoding="async"
        onLoad={() => setState("loaded")}
        onError={() => setState("error")}
        onClick={onOpen}
        style={state === "loading" ? { opacity: 0, position: "absolute", inset: 0 } : undefined}
      />
    </div>
  );
});

/* ── Receipt tick ──────────────────────────────────────────────────────
   The old UI used an Eye icon for "seen" and three different colour
   variables. One convention now: grey check → grey double → accent
   double, which is what every messaging app has trained people to read. */
function Receipt({ message }) {
  const state = receiptState(message);
  if (state === "failed") return null;
  if (state === "sending") {
    return (
      <span className="cv-tick is-sending" title="Sending" aria-label="Sending">
        <Clock size={13} />
      </span>
    );
  }
  if (state === "seen") {
    return (
      <span className="cv-tick is-seen" title="Seen" aria-label="Seen">
        <CheckCheck size={14} />
      </span>
    );
  }
  if (state === "delivered") {
    return (
      <span className="cv-tick" title="Delivered" aria-label="Delivered">
        <CheckCheck size={14} />
      </span>
    );
  }
  return (
    <span className="cv-tick" title="Sent" aria-label="Sent">
      <Check size={14} />
    </span>
  );
}

/* ── Media body ────────────────────────────────────────────────────────
   Video and file messages previously had no renderer at all, so they came
   out as an empty bubble.                                                */
function MessageMedia({ message, onOpenImage }) {
  const { message_type: type, media_url: url, media_meta: meta } = message;
  if (!url) return null;

  if (type === "image") {
    return <ChatImage src={url} alt={message.text || "Photo"} onOpen={onOpenImage} />;
  }

  if (type === "video") {
    return (
      <video
        className="cv-video"
        src={url}
        controls
        preload="metadata"
        playsInline
        aria-label={meta?.name || "Video"}
      />
    );
  }

  if (type === "audio") {
    return (
      <div style={{ width: 220, maxWidth: "100%" }}>
        <AudioMessage msg={message} />
      </div>
    );
  }

  if (type === "file") {
    return (
      <a
        className="cv-file"
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        download={meta?.name || undefined}
        onClick={(e) => e.stopPropagation()}
      >
        <span className="cv-file-icon">
          {meta?.mime?.startsWith("video/") ? <VideoIcon size={18} /> : <FileText size={18} />}
        </span>
        <span className="cv-file-text">
          <span className="cv-file-name">{meta?.name || "Attachment"}</span>
          <span className="cv-file-size">
            {meta?.size ? formatBytes(meta.size) : "Tap to open"}
          </span>
        </span>
        <Download size={16} style={{ flexShrink: 0, opacity: 0.7 }} />
      </a>
    );
  }

  return null;
}

/* ── Meeting invitation card ───────────────────────────────────────────
   The chat side of the existing meet feature: a shared invite renders as
   a card that opens the same meeting room, rather than a bare link.      */
function MeetingCard({ message, onJoin }) {
  const m = message.meeting || {};
  return (
    <div className="cv-meeting">
      <span className="cv-meeting-icon">
        <VideoIcon size={19} />
      </span>
      <span className="cv-meeting-text">
        <span className="cv-meeting-title">{m.title || "Meeting"}</span>
        <span className="cv-meeting-sub">
          {m.kind === "audio" ? "Voice meeting" : "Video meeting"} &middot; tap to join
        </span>
      </span>
      <button
        type="button"
        className="cv-meeting-join"
        onClick={(e) => {
          e.stopPropagation();
          onJoin?.(m);
        }}
      >
        Join
      </button>
    </div>
  );
}

/**
 * One message.
 *
 * Memoised on the fields that actually affect the rendering, because the
 * thread re-renders on every keystroke (typing indicator) and on every
 * presence tick. Previously each of those re-rendered every bubble.
 */
const MessageBubble = memo(
  function MessageBubble({
    message,
    sentByMe,
    isGroupStart,
    isGroupEnd,
    senderName,
    myId,
    registerRef,
    onOpenMenu,
    onOpenImage,
    onJumpToQuoted,
    onRetry,
    onToggleReaction,
    onJoinMeeting,
  }) {
    const [expanded, setExpanded] = useState(false);

    const id = String(message._id);
    const temp = id.startsWith("temp_");
    const failed = message.failed || message.status === "failed";
    const type = message.message_type || "text";
    const hasMedia = ["image", "audio", "video", "file"].includes(type) && message.media_url;
    const text = typeof message.text === "string" ? message.text : "";
    const long = isLongMessage(text);
    const shown = long && !expanded ? truncateMessage(text) : text;
    const reactions = summariseReactions(message.reactions, myId);

    const openMenu = useCallback(
      (event) => {
        event.preventDefault();
        onOpenMenu?.(message, event.currentTarget);
      },
      [message, onOpenMenu]
    );

    if (message.isDeletedForEveryone) {
      return (
        <div
          className={[
            "cv-row",
            sentByMe ? "is-out" : "is-in",
            isGroupStart ? "is-group-start" : "",
            isGroupEnd ? "is-group-end" : "",
          ].join(" ")}
        >
          <div className="cv-bubble" style={{ opacity: 0.6, fontStyle: "italic" }}>
            <p className="cv-text">This message was deleted</p>
          </div>
        </div>
      );
    }

    return (
      <div
        id={`msg_${id}`}
        data-message-id={temp ? undefined : id}
        ref={registerRef ? (el) => registerRef(message._id, el) : undefined}
        className={[
          "cv-row",
          sentByMe ? "is-out" : "is-in",
          isGroupStart ? "is-group-start" : "",
          isGroupEnd ? "is-group-end" : "",
        ].join(" ")}
      >
        <div
          className={[
            "cv-bubble",
            hasMedia && type !== "audio" ? "is-media" : "",
            hasMedia && text ? "has-text" : "",
            failed ? "is-failed" : "",
          ].join(" ")}
          onContextMenu={openMenu}
          onDoubleClick={openMenu}
          role="group"
          aria-label={`${sentByMe ? "You" : senderName || "Them"}: ${messagePreview(message)}`}
        >
          {/* Quoted reply */}
          {message.replyTo && (
            <button
              type="button"
              className="cv-quote"
              onClick={(e) => {
                e.stopPropagation();
                onJumpToQuoted?.(message.replyTo);
              }}
            >
              <span className="cv-quote-who">
                {String(message.replyTo.from_user_id) === String(myId)
                  ? "You"
                  : senderName || "Them"}
              </span>
              <span className="cv-quote-text">{messagePreview(message.replyTo)}</span>
            </button>
          )}

          {type === "meeting" ? (
            <MeetingCard message={message} onJoin={onJoinMeeting} />
          ) : (
            hasMedia && (
              <div style={text ? { marginBottom: 6 } : undefined}>
                <MessageMedia
                  message={message}
                  onOpenImage={() => onOpenImage?.(message)}
                />
              </div>
            )
          )}

          {text && (
            <div style={hasMedia && type !== "audio" ? { padding: "0 6px" } : undefined}>
              <p className="cv-text">
                <RichText text={shown} />
                {long && !expanded && "…"}
              </p>
              {long && (
                <button
                  type="button"
                  className="cv-more"
                  onClick={(e) => {
                    e.stopPropagation();
                    setExpanded((v) => !v);
                  }}
                >
                  {expanded ? "Show less" : "Read more"}
                </button>
              )}
            </div>
          )}
        </div>

        {/* Reactions sit half-overlapping the bubble's bottom edge */}
        {reactions.length > 0 && (
          <div className="cv-reactions">
            {reactions.map((r) => (
              <button
                key={r.emoji}
                type="button"
                className={`cv-reaction${r.mine ? " is-mine" : ""}`}
                onClick={() => onToggleReaction?.(message, r.emoji)}
                aria-label={`${r.emoji} ${r.count}${r.mine ? ", including you" : ""}`}
              >
                <span aria-hidden="true">{r.emoji}</span>
                {r.count > 1 && <span>{r.count}</span>}
              </button>
            ))}
          </div>
        )}

        {/* Only the last bubble of a run carries the clock, so a burst
            shows one timestamp instead of five. */}
        {(isGroupEnd || failed) && (
          <div className="cv-meta">
            {failed ? (
              <>
                <AlertCircle size={12} aria-hidden="true" />
                <span>Not sent</span>
                <button
                  type="button"
                  className="cv-retry"
                  onClick={() => onRetry?.(message)}
                >
                  <RotateCcw size={11} /> Retry
                </button>
              </>
            ) : (
              <>
                <span>{formatClock(message.createdAt)}</span>
                {message.editedAt && <span className="cv-edited">edited</span>}
                {sentByMe && <Receipt message={message} />}
              </>
            )}
          </div>
        )}
      </div>
    );
  },
  (prev, next) => {
    const a = prev.message;
    const b = next.message;
    return (
      a._id === b._id &&
      a.text === b.text &&
      a.status === b.status &&
      a.failed === b.failed &&
      a.media_url === b.media_url &&
      a.editedAt === b.editedAt &&
      a.isDeletedForEveryone === b.isDeletedForEveryone &&
      a.reactions === b.reactions &&
      prev.isGroupStart === next.isGroupStart &&
      prev.isGroupEnd === next.isGroupEnd &&
      prev.sentByMe === next.sentByMe &&
      prev.senderName === next.senderName
    );
  }
);

export default MessageBubble;
