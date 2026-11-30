import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router-dom";
import { X, MessageCircle, PhoneMissed, Heart, UserPlus, Megaphone } from "lucide-react";
import axiosBase from "../../utils/axiosBase";
import { soundsEnabled } from "../../utils/sounds";
import { playChime } from "../../utils/ringtone";
import ProfileAvatar from "./ProfileAvatar";
import "../../styles/inappalerts.css";

const MAX_VISIBLE = 3;
const DISMISS_MS = 5200;

/** category → the notification setting that governs it, and an icon. */
const CATEGORY = {
  messages:  { setting: "messages", Icon: MessageCircle, kind: "message" },
  calls:     { setting: "calls",    Icon: PhoneMissed,   kind: "notify" },
  comments:  { setting: "comments", Icon: Heart,         kind: "notify" },
  following: { setting: "follows",  Icon: UserPlus,      kind: "notify" },
  profile:   { setting: null,       Icon: UserPlus,      kind: "notify" },
  inbox:     { setting: null,       Icon: Megaphone,     kind: "notify" },
};

/**
 * Alerts for things that arrive while the app is open.
 *
 * The service worker deliberately stays quiet when a tab is visible, and the
 * chat screen only chimes for the conversation you're looking at — so without
 * this, a message that lands while you're reading the feed is completely
 * silent. This is the in-app half of "notify me", and it obeys the same
 * switches as push: the account's per-category toggles, in-app sounds, and
 * quiet hours (the server marks those payloads `silent`).
 */
export default function InAppAlerts({ enabled = true }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [alerts, setAlerts] = useState([]);
  const settingsRef = useRef(null);
  const pathRef = useRef(location.pathname);
  const timersRef = useRef(new Map());

  useEffect(() => { pathRef.current = location.pathname; }, [location.pathname]);

  /* The account's own switches. Refreshed whenever Settings saves. */
  const loadSettings = useCallback(async () => {
    if (!localStorage.getItem("token")) return;
    try {
      const { data } = await axiosBase.get("/api/settings");
      settingsRef.current = data?.settings?.notificationSettings || {};
    } catch {
      settingsRef.current = {}; // fail open: better a chime than silence
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    loadSettings();
    window.addEventListener("notificationSettingsChanged", loadSettings);
    window.addEventListener("authChanged", loadSettings);
    return () => {
      window.removeEventListener("notificationSettingsChanged", loadSettings);
      window.removeEventListener("authChanged", loadSettings);
    };
  }, [enabled, loadSettings]);

  const dismiss = useCallback((id) => {
    clearTimeout(timersRef.current.get(id));
    timersRef.current.delete(id);
    setAlerts((prev) => prev.filter((a) => a.id !== id));
  }, []);

  useEffect(() => () => {
    timersRef.current.forEach(clearTimeout);
    timersRef.current.clear();
  }, []);

  useEffect(() => {
    if (!enabled) return;

    const onNotification = (event) => {
      const n = event.detail?.notification;
      if (!n) return;

      const category = n.category || "inbox";
      const meta = CATEGORY[category] || CATEGORY.inbox;

      // The server already folded quiet hours and the category switch into
      // this flag; trust it, and check our own copy too in case the socket
      // payload predates a settings change.
      if (n.silent) return;
      const settings = settingsRef.current;
      if (settings && meta.setting && settings[meta.setting] === false) return;

      // Don't talk over the screen that already shows this.
      const path = pathRef.current;
      if (category === "messages" && n.senderId && path.includes(`/chatbox/${n.senderId}`)) return;
      if (n.chatId && path.includes(n.chatId)) return;
      if (path.startsWith("/notification")) return;

      const id = n._id || n.id || n.notificationId || `${Date.now()}-${Math.random()}`;

      setAlerts((prev) => {
        if (prev.some((a) => a.id === id)) return prev;
        // Several messages from one person collapse instead of stacking up.
        const sameSender = category === "messages" && n.senderId
          ? prev.findIndex((a) => a.senderId === String(n.senderId))
          : -1;
        const entry = {
          id,
          category,
          text: n.text || "",
          link: n.link || (n.senderId && category === "messages" ? `/chatbox/${n.senderId}` : "/notification"),
          senderId: n.senderId ? String(n.senderId) : null,
          user: {
            _id: n.senderId,
            name: n.senderName || "",
            profilePicUrl: n.senderImage || "",
            profilePicBackground: n.senderBackground || "",
          },
          extra: sameSender >= 0 ? (prev[sameSender].extra || 1) + 1 : 0,
        };
        const next = sameSender >= 0
          ? prev.map((a, i) => (i === sameSender ? entry : a))
          : [...prev, entry];
        return next.slice(-MAX_VISIBLE);
      });

      if (soundsEnabled() && settings?.sound !== false) playChime(meta.kind);

      clearTimeout(timersRef.current.get(id));
      timersRef.current.set(id, setTimeout(() => dismiss(id), DISMISS_MS));
    };

    window.addEventListener("newNotificationReceived", onNotification);
    return () => window.removeEventListener("newNotificationReceived", onNotification);
  }, [enabled, dismiss]);

  if (!enabled || alerts.length === 0) return null;

  return createPortal(
    <div className="iaa-stack" role="region" aria-label="New alerts">
      {alerts.map((a) => {
        const { Icon } = CATEGORY[a.category] || CATEGORY.inbox;
        return (
          <div key={a.id} className="iaa-toast" role="status">
            <button
              type="button"
              className="iaa-body"
              onClick={() => { dismiss(a.id); navigate(a.link); }}
            >
              {a.user.name || a.user.profilePicUrl ? (
                <ProfileAvatar user={a.user} size={38} />
              ) : (
                <span className="iaa-icon"><Icon size={18} /></span>
              )}
              <span className="iaa-text">
                {a.user.name && <strong>{a.user.name}</strong>}
                <span className="iaa-line">{a.text}</span>
                {a.extra > 1 && <span className="iaa-more">{a.extra} new messages</span>}
              </span>
            </button>
            <button
              type="button"
              className="iaa-close"
              onClick={() => dismiss(a.id)}
              aria-label="Dismiss"
            >
              <X size={14} />
            </button>
          </div>
        );
      })}
    </div>,
    document.body
  );
}
