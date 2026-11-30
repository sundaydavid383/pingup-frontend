import React, { useState, useRef, useEffect } from "react";
import {
  Phone,
  Video,
  MoreVertical,
  Search,
  ArrowLeft,
  User,
  BellOff,
  Bell,
  Trash2,
  Ban,
  Flag,
  Palette,
  Pin,
  PinOff,
} from "lucide-react";
import ProfileAvatar from "../shared/ProfileAvatar";
import Tooltip from "../shared/Tooltip";
import AppearancePicker from "../AppearancePicker";

/**
 * The conversation header: who you are talking to, their presence, the
 * call buttons and the overflow menu.
 *
 * The previous header mixed three layouts (loading, empty-chat and normal)
 * in one function and rendered every dialog inside itself, which is why it
 * ran to ~400 lines. Dialogs are now owned by the parent; this renders a
 * header.
 */
export default function ChatHeader({
  receiver,
  presence,
  typing,
  isOnline,
  loading,
  muted,
  pinned,
  themeTargetRef,
  showBack,
  onBack,
  onOpenProfile,
  onAudioCall,
  onVideoCall,
  onSearch,
  onToggleMute,
  onTogglePin,
  onClearChat,
  onBlock,
  onReport,
  isBlocked,
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);
  const buttonRef = useRef(null);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const onDown = (e) => {
      // The appearance picker renders into a portal outside this subtree,
      // so a click inside it must not close the menu.
      if (e.target.closest?.(".theme-dropdown-portal")) return;
      if (
        menuRef.current?.contains(e.target) ||
        buttonRef.current?.contains(e.target)
      ) {
        return;
      }
      setMenuOpen(false);
    };
    const onKey = (e) => {
      if (e.key === "Escape") {
        setMenuOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  if (loading && !receiver) {
    return (
      <header className="cv-head">
        <div
          className="cv-skel-bubble"
          style={{ width: 40, height: 40, borderRadius: "50%" }}
        />
        <div style={{ flex: 1, display: "grid", gap: 6 }}>
          <div className="cv-skel-bubble" style={{ width: 130, height: 13, borderRadius: 6 }} />
          <div className="cv-skel-bubble" style={{ width: 80, height: 11, borderRadius: 6 }} />
        </div>
      </header>
    );
  }

  const name = receiver?.name || receiver?.username || "Conversation";
  const online = Boolean(receiver?._id && isOnline?.(receiver._id));

  const act = (fn) => () => {
    setMenuOpen(false);
    fn?.();
  };

  return (
    <header className="cv-head">
      {showBack && (
        <button type="button" className="cv-icon-btn" onClick={onBack} aria-label="Back to conversations">
          <ArrowLeft size={20} />
        </button>
      )}

      <button type="button" className="cv-head-id" onClick={onOpenProfile}>
        <span className="cv-head-avatar">
          <ProfileAvatar user={receiver} size={40} ring={false} />
          {online && <span className="cv-dot" />}
        </span>
        <span className="cv-head-text">
          <span className="cv-head-name">{name}</span>
          {/* Typing takes priority over presence — it is the more useful
              signal at that moment, and it stops the line flickering
              between "Online" and "typing…". */}
          {typing ? (
            <span className="cv-head-sub is-typing">typing…</span>
          ) : presence ? (
            <span className={`cv-head-sub${online ? " is-online" : ""}`}>{presence}</span>
          ) : null}
        </span>
      </button>

      <div className="cv-head-actions" data-guide-target="chat-call-controls">
        <Tooltip content="Search in conversation">
          <button type="button" className="cv-icon-btn" onClick={onSearch} aria-label="Search in conversation">
            <Search size={19} />
          </button>
        </Tooltip>

        <Tooltip
          content={isBlocked ? "Unblock to call" : "Voice call"}
          disabled={Boolean(receiver) && !isBlocked}
        >
          <button
            type="button"
            className="cv-icon-btn"
            onClick={onAudioCall}
            disabled={!receiver || isBlocked}
            aria-label="Start a voice call"
          >
            <Phone size={19} />
          </button>
        </Tooltip>

        <Tooltip
          content={isBlocked ? "Unblock to call" : "Video call"}
          disabled={Boolean(receiver) && !isBlocked}
        >
          <button
            type="button"
            className="cv-icon-btn"
            onClick={onVideoCall}
            disabled={!receiver || isBlocked}
            aria-label="Start a video call"
          >
            <Video size={19} />
          </button>
        </Tooltip>

        <div style={{ position: "relative" }}>
          <button
            ref={buttonRef}
            type="button"
            className={`cv-icon-btn${menuOpen ? " is-on" : ""}`}
            onClick={() => setMenuOpen((v) => !v)}
            aria-label="Conversation options"
            aria-expanded={menuOpen}
            aria-haspopup="menu"
            data-guide-target="chat-more-options"
          >
            <MoreVertical size={19} />
          </button>

          {menuOpen && (
            <div
              ref={menuRef}
              role="menu"
              className="cv-pop"
              style={{ top: "calc(100% + 6px)", right: 0, minWidth: 236 }}
            >
              <button type="button" role="menuitem" className="cv-pop-item" onClick={act(onOpenProfile)}>
                <User size={16} /> View profile
              </button>
              <button type="button" role="menuitem" className="cv-pop-item" onClick={act(onSearch)}>
                <Search size={16} /> Search in conversation
              </button>
              <button type="button" role="menuitem" className="cv-pop-item" onClick={act(onTogglePin)}>
                {pinned ? <PinOff size={16} /> : <Pin size={16} />}
                {pinned ? "Unpin conversation" : "Pin conversation"}
              </button>
              <button type="button" role="menuitem" className="cv-pop-item" onClick={act(onToggleMute)}>
                {muted ? <Bell size={16} /> : <BellOff size={16} />}
                {muted ? "Unmute notifications" : "Mute notifications"}
              </button>

              <div className="cv-pop-sep" />
              <div className="cv-pop-label">
                <Palette size={11} style={{ display: "inline", marginRight: 5 }} />
                Appearance
              </div>
              <div
                style={{ padding: "2px 6px 6px" }}
                onClick={(e) => e.stopPropagation()}
              >
                <AppearancePicker containerRef={themeTargetRef} />
              </div>

              <div className="cv-pop-sep" />
              <button
                type="button"
                role="menuitem"
                className="cv-pop-item is-danger"
                onClick={act(onClearChat)}
              >
                <Trash2 size={16} /> Clear conversation
              </button>
              <button
                type="button"
                role="menuitem"
                className="cv-pop-item is-danger"
                onClick={act(onBlock)}
              >
                <Ban size={16} /> {isBlocked ? "Unblock" : "Block"} {receiver?.username || "user"}
              </button>
              <button
                type="button"
                role="menuitem"
                className="cv-pop-item is-danger"
                onClick={act(onReport)}
              >
                <Flag size={16} /> Report
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
