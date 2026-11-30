import React, { useState, useMemo, useCallback, useEffect, useRef } from "react";
import { Search, Check, Loader2, Forward, X } from "lucide-react";
import toast from "react-hot-toast";
import axiosBase from "../../utils/axiosBase";
import ProfileAvatar from "../shared/ProfileAvatar";
import { useMessageSeen } from "../../../MessageSeenContext";
import { messagePreview } from "../../utils/chatFormat";

/**
 * Forward a message to one or more existing conversations.
 *
 * It reuses the conversation list already loaded in context rather than
 * fetching contacts again, and sends through the normal send endpoint so
 * every rule the server enforces (blocks, privacy, membership) still
 * applies to a forward.
 *
 * Media is forwarded by reference: the server already hosts the file, so
 * the copy carries the same media_url rather than re-uploading it.
 */
export default function ForwardDialog({ message, myId, onClose }) {
  const { conversations } = useMessageSeen();
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState(() => new Set());
  const [sending, setSending] = useState(false);
  const inputRef = useRef(null);

  useEffect(() => {
    inputRef.current?.focus();
    const onKey = (e) => {
      if (e.key === "Escape" && !sending) onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose, sending]);

  const targets = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (conversations || [])
      .filter((c) => c.otherUser)
      .filter((c) => {
        if (!q) return true;
        const u = c.otherUser;
        return (
          u.name?.toLowerCase().includes(q) || u.username?.toLowerCase().includes(q)
        );
      });
  }, [conversations, query]);

  const toggle = useCallback((id) => {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const forward = useCallback(async () => {
    if (!picked.size) return;
    setSending(true);

    const chosen = targets.filter((c) => picked.has(c._id));
    const results = await Promise.allSettled(
      chosen.map((c) =>
        axiosBase.post(
          "/api/chat/message",
          {
            chatId: c._id,
            from_user_id: myId,
            to_user_id: c.otherUser._id,
            text: message.text || "",
            // The file already lives on the server; forwarding points at it
            // rather than uploading a second copy.
            forwardOf: message._id,
          },
          { headers: { "Content-Type": "application/json" } }
        )
      )
    );

    const failed = results.filter((r) => r.status === "rejected").length;
    setSending(false);

    if (failed === 0) {
      toast.success(
        `Forwarded to ${chosen.length} ${chosen.length === 1 ? "conversation" : "conversations"}`
      );
      onClose();
    } else if (failed === chosen.length) {
      toast.error("Couldn't forward that message.");
    } else {
      toast.error(`Forwarded to ${chosen.length - failed}, ${failed} failed.`);
      onClose();
    }
  }, [picked, targets, message, myId, onClose]);

  return (
    <div
      className="cv-dialog-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget && !sending) onClose();
      }}
    >
      <div
        className="cv-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="forward-title"
        style={{ maxWidth: 440, padding: 0, overflow: "hidden" }}
      >
        <div style={{ padding: "18px 20px 12px" }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
            }}
          >
            <h3 id="forward-title" style={{ margin: 0 }}>
              Forward message
            </h3>
            <button
              type="button"
              className="cv-icon-btn"
              style={{ width: 30, height: 30 }}
              onClick={onClose}
              aria-label="Close"
            >
              <X size={16} />
            </button>
          </div>
          <p
            style={{
              margin: "6px 0 12px",
              font: "400 13px/1.45 var(--pro-font)",
              color: "var(--pro-muted)",
              display: "-webkit-box",
              WebkitLineClamp: 2,
              WebkitBoxOrient: "vertical",
              overflow: "hidden",
            }}
          >
            &ldquo;{messagePreview(message)}&rdquo;
          </p>

          <div style={{ position: "relative" }}>
            <Search
              size={15}
              style={{
                position: "absolute",
                left: 11,
                top: "50%",
                transform: "translateY(-50%)",
                color: "var(--pro-faint)",
              }}
            />
            <input
              ref={inputRef}
              type="search"
              className="cv-search-input"
              style={{ paddingLeft: 33 }}
              placeholder="Search conversations"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search conversations to forward to"
            />
          </div>
        </div>

        <div style={{ maxHeight: 300, overflowY: "auto", padding: "0 10px" }}>
          {targets.length === 0 ? (
            <div style={{ padding: "28px 16px", textAlign: "center" }}>
              <p style={{ margin: 0, font: "400 13px/1.5 var(--pro-font)", color: "var(--pro-muted)" }}>
                {query.trim()
                  ? `No conversations match “${query.trim()}”.`
                  : "You don't have any conversations to forward to yet."}
              </p>
            </div>
          ) : (
            targets.map((c) => {
              const on = picked.has(c._id);
              return (
                <button
                  key={c._id}
                  type="button"
                  className="cv-pop-item"
                  style={{ width: "100%", padding: "9px 10px" }}
                  onClick={() => toggle(c._id)}
                  aria-pressed={on}
                >
                  <ProfileAvatar user={c.otherUser} size={36} ring={false} />
                  <span style={{ flex: 1, minWidth: 0, textAlign: "left" }}>
                    <span
                      style={{
                        display: "block",
                        font: "600 13.5px/1.35 var(--pro-font)",
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                    >
                      {c.otherUser.name || c.otherUser.username}
                    </span>
                    <span
                      style={{
                        display: "block",
                        font: "400 11.5px/1.3 var(--pro-font)",
                        color: "var(--pro-faint)",
                      }}
                    >
                      @{c.otherUser.username}
                    </span>
                  </span>
                  <span
                    style={{
                      width: 20,
                      height: 20,
                      flexShrink: 0,
                      display: "grid",
                      placeItems: "center",
                      borderRadius: 6,
                      border: `1.5px solid ${on ? "var(--pro-accent)" : "var(--pro-border-strong)"}`,
                      background: on ? "var(--pro-accent)" : "transparent",
                      color: "#fff",
                    }}
                  >
                    {on && <Check size={13} />}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "flex-end",
            gap: 8,
            padding: "12px 20px 18px",
            borderTop: "1px solid var(--cv-divider)",
            marginTop: 8,
          }}
        >
          <button type="button" className="cv-btn cv-btn-ghost" onClick={onClose} disabled={sending}>
            Cancel
          </button>
          <button
            type="button"
            className="cv-btn cv-btn-primary"
            onClick={forward}
            disabled={!picked.size || sending}
          >
            {sending ? (
              <Loader2 size={14} style={{ animation: "spin 1s linear infinite" }} />
            ) : (
              <>
                <Forward size={14} style={{ display: "inline", marginRight: 5 }} />
                Forward{picked.size ? ` (${picked.size})` : ""}
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
