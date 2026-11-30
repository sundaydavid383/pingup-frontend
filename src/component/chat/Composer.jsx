import React, {
  useRef,
  useState,
  useEffect,
  useCallback,
  useMemo,
  lazy,
  Suspense,
} from "react";
import {
  Paperclip,
  Smile,
  Mic,
  SendHorizonal,
  X,
  ImageIcon,
  Video as VideoIcon,
  FileText,
  Loader2,
  Reply,
  Pencil,
} from "lucide-react";
import toast from "react-hot-toast";
import {
  attachmentKind,
  formatBytes,
  messagePreview,
  MAX_ATTACHMENT_BYTES,
} from "../../utils/chatFormat";

// The emoji picker is ~200KB; it must not be in the chat's initial bundle.
const EmojiPicker = lazy(() => import("emoji-picker-react"));

/**
 * The message composer.
 *
 * What it adds over the previous input: a real emoji picker, attachments of
 * any type with removable previews and upload progress, drafts preserved
 * per conversation, an edit mode, throttled typing signals, and a send
 * button whose disabled state reflects whether there is anything to send.
 *
 * Typing used to emit a socket event on *every* keystroke and never send
 * stopTyping; both are fixed here.
 */
export default function Composer({
  disabled = false,
  sending = false,
  uploadProgress = null, // 0..100 while a media message uploads
  replyTo,
  editing,
  draft = "",
  attachment,
  onDraftChange,
  onAttach,
  onClearAttachment,
  onSend,
  onCancelReply,
  onCancelEdit,
  onStartRecording,
  onTyping,
  onStopTyping,
  inputRef,
  placeholder = "Write a message",
}) {
  const localRef = useRef(null);
  const ref = inputRef || localRef;
  const fileRef = useRef(null);
  const [attachOpen, setAttachOpen] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [accept, setAccept] = useState("");
  const wrapRef = useRef(null);

  const canSend = Boolean(draft.trim() || attachment) && !sending && !disabled;

  /* ── Auto-grow the textarea ──────────────────────────────────────────
     Driven by the value so it also shrinks when a draft is cleared or a
     different conversation's draft is loaded. */
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }, [draft, ref]);

  /* ── Close popovers on outside click / Escape ────────────────────── */
  useEffect(() => {
    if (!attachOpen && !emojiOpen) return undefined;
    const onDown = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setAttachOpen(false);
        setEmojiOpen(false);
      }
    };
    const onKey = (e) => {
      if (e.key === "Escape") {
        setAttachOpen(false);
        setEmojiOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [attachOpen, emojiOpen]);

  /* ── Typing signal, throttled ────────────────────────────────────────
     One emit at most every 2s while typing, and a stopTyping 2.5s after
     the last keystroke (or immediately on send). */
  const lastTypingRef = useRef(0);
  const stopTimerRef = useRef(null);

  const signalTyping = useCallback(() => {
    const now = Date.now();
    if (now - lastTypingRef.current > 2000) {
      lastTypingRef.current = now;
      onTyping?.();
    }
    clearTimeout(stopTimerRef.current);
    stopTimerRef.current = setTimeout(() => {
      lastTypingRef.current = 0;
      onStopTyping?.();
    }, 2500);
  }, [onTyping, onStopTyping]);

  useEffect(() => () => clearTimeout(stopTimerRef.current), []);

  const stopTypingNow = useCallback(() => {
    clearTimeout(stopTimerRef.current);
    lastTypingRef.current = 0;
    onStopTyping?.();
  }, [onStopTyping]);

  /* ── Send ────────────────────────────────────────────────────────── */
  const submit = useCallback(() => {
    if (!canSend) return;
    stopTypingNow();
    setEmojiOpen(false);
    setAttachOpen(false);
    onSend?.();
  }, [canSend, onSend, stopTypingNow]);

  const onKeyDown = useCallback(
    (e) => {
      // Enter sends, Shift+Enter makes a newline. On mobile the virtual
      // keyboard's Enter should insert a newline instead, since there is a
      // visible send button and no easy Shift.
      const isMobile = window.matchMedia("(max-width: 767px)").matches;
      if (e.key === "Enter" && !e.shiftKey && !isMobile && !e.nativeEvent?.isComposing) {
        e.preventDefault();
        submit();
      }
      if (e.key === "Escape") {
        if (editing) onCancelEdit?.();
        else if (replyTo) onCancelReply?.();
      }
    },
    [submit, editing, replyTo, onCancelEdit, onCancelReply]
  );

  /* ── Attachments ─────────────────────────────────────────────────── */
  const pick = useCallback((acceptAttr) => {
    setAccept(acceptAttr);
    setAttachOpen(false);
    // Let the accept attribute land before opening the picker, otherwise
    // the dialog shows the previous filter.
    requestAnimationFrame(() => fileRef.current?.click());
  }, []);

  const onFileChosen = useCallback(
    (e) => {
      const file = e.target.files?.[0];
      e.target.value = ""; // so picking the same file twice still fires
      if (!file) return;
      if (file.size > MAX_ATTACHMENT_BYTES) {
        toast.error(
          `That file is ${formatBytes(file.size)}. The limit is ${formatBytes(
            MAX_ATTACHMENT_BYTES
          )}.`
        );
        return;
      }
      onAttach?.(file);
    },
    [onAttach]
  );

  /* ── Paste an image straight into the composer ───────────────────── */
  const onPaste = useCallback(
    (e) => {
      const file = [...(e.clipboardData?.items || [])]
        .filter((i) => i.kind === "file")
        .map((i) => i.getAsFile())
        .find((f) => f && f.size <= MAX_ATTACHMENT_BYTES);
      if (file) {
        e.preventDefault();
        onAttach?.(file);
      }
    },
    [onAttach]
  );

  const previewUrl = useMemo(() => {
    if (!attachment) return null;
    const kind = attachmentKind(attachment);
    if (kind !== "image") return null;
    return URL.createObjectURL(attachment);
  }, [attachment]);

  // Revoke the object URL when the attachment changes or unmounts, or the
  // blob stays alive for the life of the tab.
  useEffect(() => {
    if (!previewUrl) return undefined;
    return () => URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const attachKind = attachment ? attachmentKind(attachment) : null;

  return (
    <div className="cv-composer" ref={wrapRef}>
      <div className="cv-composer-inner" style={{ position: "relative" }}>
        {/* Reply / edit banner */}
        {(replyTo || editing) && (
          <div className="cv-banner">
            {editing ? <Pencil size={15} color="var(--pro-accent)" /> : <Reply size={15} color="var(--pro-accent)" />}
            <div className="cv-banner-text">
              <div className="cv-banner-label">
                {editing ? "Editing message" : `Replying to ${replyTo?.who || "message"}`}
              </div>
              <div className="cv-banner-body">
                {editing ? editing.text : messagePreview(replyTo)}
              </div>
            </div>
            <button
              type="button"
              className="cv-icon-btn"
              style={{ width: 30, height: 30 }}
              onClick={editing ? onCancelEdit : onCancelReply}
              aria-label={editing ? "Cancel edit" : "Cancel reply"}
            >
              <X size={16} />
            </button>
          </div>
        )}

        {/* Attachment preview, removable before sending */}
        {attachment && (
          <div className="cv-tray">
            <div className="cv-chip">
              {previewUrl ? (
                <img src={previewUrl} alt="" className="cv-chip-thumb" />
              ) : (
                <span className="cv-chip-icon">
                  {attachKind === "video" ? (
                    <VideoIcon size={18} />
                  ) : attachKind === "audio" ? (
                    <Mic size={18} />
                  ) : (
                    <FileText size={18} />
                  )}
                </span>
              )}
              <span className="cv-chip-text">
                <span className="cv-chip-name">{attachment.name}</span>
                <span className="cv-chip-sub">
                  {uploadProgress != null
                    ? `Uploading ${Math.round(uploadProgress)}%`
                    : formatBytes(attachment.size)}
                </span>
              </span>
              {uploadProgress == null && (
                <button
                  type="button"
                  className="cv-chip-x"
                  onClick={onClearAttachment}
                  aria-label="Remove attachment"
                >
                  <X size={12} />
                </button>
              )}
              {uploadProgress != null && (
                <div className="cv-progress">
                  <div className="cv-progress-bar" style={{ width: `${uploadProgress}%` }} />
                </div>
              )}
            </div>
          </div>
        )}

        {/* Emoji picker */}
        {emojiOpen && (
          <div className="cv-pop" style={{ bottom: "100%", left: 0, marginBottom: 8, padding: 0 }}>
            <Suspense
              fallback={
                <div style={{ padding: 24, display: "grid", placeItems: "center" }}>
                  <Loader2 size={18} style={{ animation: "spin 1s linear infinite" }} />
                </div>
              }
            >
              <EmojiPicker
                onEmojiClick={(e) => {
                  // Insert at the caret rather than appending, so the
                  // picker is usable mid-sentence.
                  const el = ref.current;
                  const start = el?.selectionStart ?? draft.length;
                  const end = el?.selectionEnd ?? draft.length;
                  const next = draft.slice(0, start) + e.emoji + draft.slice(end);
                  onDraftChange?.(next);
                  requestAnimationFrame(() => {
                    if (!el) return;
                    el.focus();
                    const caret = start + e.emoji.length;
                    el.setSelectionRange(caret, caret);
                  });
                }}
                lazyLoadEmojis
                skinTonesDisabled
                searchDisabled={false}
                previewConfig={{ showPreview: false }}
                width={Math.min(340, window.innerWidth - 32)}
                height={360}
              />
            </Suspense>
          </div>
        )}

        {/* Attach menu */}
        {attachOpen && (
          <div className="cv-pop" style={{ bottom: "100%", left: 0, marginBottom: 8, minWidth: 196 }}>
            <button type="button" className="cv-pop-item" onClick={() => pick("image/*")}>
              <ImageIcon size={16} /> Photo
            </button>
            <button type="button" className="cv-pop-item" onClick={() => pick("video/*")}>
              <VideoIcon size={16} /> Video
            </button>
            <button type="button" className="cv-pop-item" onClick={() => pick("")}>
              <FileText size={16} /> Document
            </button>
          </div>
        )}

        <input
          ref={fileRef}
          type="file"
          accept={accept || undefined}
          hidden
          onChange={onFileChosen}
        />

        <div className="cv-field">
          <button
            type="button"
            className={`cv-icon-btn${attachOpen ? " is-on" : ""}`}
            style={{ width: 34, height: 34 }}
            onClick={() => {
              setEmojiOpen(false);
              setAttachOpen((v) => !v);
            }}
            disabled={disabled || Boolean(attachment)}
            aria-label="Attach a file"
            aria-expanded={attachOpen}
          >
            <Paperclip size={19} />
          </button>

          <textarea
            ref={ref}
            className="cv-input"
            rows={1}
            value={draft}
            placeholder={placeholder}
            disabled={disabled}
            onChange={(e) => {
              onDraftChange?.(e.target.value);
              if (e.target.value.trim()) signalTyping();
              else stopTypingNow();
            }}
            onKeyDown={onKeyDown}
            onPaste={onPaste}
            onBlur={stopTypingNow}
            aria-label="Message"
          />

          <button
            type="button"
            className={`cv-icon-btn${emojiOpen ? " is-on" : ""}`}
            style={{ width: 34, height: 34 }}
            onClick={() => {
              setAttachOpen(false);
              setEmojiOpen((v) => !v);
            }}
            disabled={disabled}
            aria-label="Insert an emoji"
            aria-expanded={emojiOpen}
          >
            <Smile size={19} />
          </button>

          {/* Mic when there is nothing to send, send button otherwise —
              one primary action at a time. */}
          {canSend || sending ? (
            <button
              type="button"
              className="cv-send"
              onClick={submit}
              disabled={!canSend}
              aria-label={editing ? "Save changes" : "Send message"}
            >
              {sending ? (
                <Loader2 size={18} style={{ animation: "spin 1s linear infinite" }} />
              ) : (
                <SendHorizonal size={18} />
              )}
            </button>
          ) : (
            <button
              type="button"
              className="cv-icon-btn"
              style={{ width: 38, height: 38 }}
              onClick={onStartRecording}
              disabled={disabled || Boolean(editing)}
              aria-label="Record a voice message"
            >
              <Mic size={20} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
