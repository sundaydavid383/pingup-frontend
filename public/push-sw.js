/* eslint-disable no-restricted-globals */
// push-sw.js — imported by the Workbox-generated sw.js (see vite.config.js
// `workbox.importScripts`). Shows SpringsCircle alerts in the device's
// notification panel while the app is closed, minimised or in a background
// tab — on Android, Windows, macOS and iOS/iPadOS (Home Screen app).
//
// Payload (from server/utils/sendPushToUser.js):
//   { type, title, body, icon, badge, image, url, tag, timestamp, mustShow, data:{…} }
// Types: message · call · call_cancel · meeting · meeting_ended · live · live_ended · announcement · notification

const ICON = "/icons/icon-192.png";
const BADGE = "/icons/badge-96.png"; // white silhouette: Android status bar
const CALL_VIBRATE = [500, 250, 500, 250, 500, 250, 500];
const RING_VIBRATE = [300, 150, 300, 150, 300];
const MSG_VIBRATE = [120, 60, 120];

async function getWindows() {
  return self.clients.matchAll({ type: "window", includeUncontrolled: true });
}
/** The app is on screen right now (it shows the event itself). */
function hasVisibleWindow(windows) {
  return windows.some((c) => c.visibilityState === "visible" && c.focused);
}
function broadcast(windows, msg) {
  windows.forEach((c) => c.postMessage(msg));
}
async function closeTag(tag) {
  const list = await self.registration.getNotifications({ tag });
  list.forEach((n) => n.close());
}
/** Unread count on the installed app's icon (Android, Windows, macOS, iOS 16.4+). */
function setBadge(count) {
  try {
    if (typeof count !== "number") return;
    if (count > 0) self.navigator.setAppBadge?.(count);
    else self.navigator.clearAppBadge?.();
  } catch { /* unsupported */ }
}

/** Options shared by every notification. */
function base(p, extra = {}) {
  const d = p.data || {};
  return {
    icon: p.icon || ICON,
    badge: BADGE,
    timestamp: p.timestamp || Date.now(),
    silent: !!d.silent,
    lang: "en",
    ...extra,
  };
}

// ── Messages (direct + group) ─────────────────────────────────────────
async function showMessage(p) {
  const d = p.data || {};
  const group = !!d.groupId;
  const tag = p.tag || (group ? `group-${d.groupId}` : "message");
  // Several messages from one chat collapse into a single notification.
  const existing = await self.registration.getNotifications({ tag });
  const prevCount = existing[0]?.data?.count || (existing.length ? 1 : 0);
  const count = prevCount + 1;
  const keepIcon = existing[0]?.icon; // keep the sender's photo when collapsing
  existing.forEach((n) => n.close());
  if (!p.icon && keepIcon) p = { ...p, icon: keepIcon };

  const title = group ? d.groupName || p.title : d.senderName || p.title;
  const latest = p.body || "New message";
  const body = count > 1 ? `${latest}\n${count} new messages` : latest;

  return self.registration.showNotification(title, base(p, {
    body,
    tag,
    renotify: true,
    vibrate: MSG_VIBRATE,
    data: { ...d, url: d.url || p.url, type: "message", count },
    actions: [{ action: "open", title: group ? "Open group" : "Reply" }],
  }));
}

// ── 1:1 calls ─────────────────────────────────────────────────────────
async function showCall(p) {
  const d = p.data || {};
  if (d.expiresAt && Date.parse(d.expiresAt) < Date.now()) return; // stale push
  return self.registration.showNotification(p.title || "Incoming call", base(p, {
    body: p.body || `Incoming ${d.callType || "audio"} call`,
    tag: p.tag || `call-${d.callId}`,
    renotify: true,
    requireInteraction: true,
    vibrate: CALL_VIBRATE,
    silent: false,
    data: { ...d, url: p.url, type: "call" },
    actions: [
      { action: "accept", title: "📞 Answer" },
      { action: "decline", title: "Decline" },
    ],
  }));
}

async function showCallCancel(p) {
  const d = p.data || {};
  const tag = p.tag || `call-${d.callId}`;
  await closeTag(tag);
  if (!d.missed) return;
  return self.registration.showNotification(p.title || "Missed call", base(p, {
    body: p.body || "You missed a call",
    tag,
    renotify: false,
    data: { ...d, url: p.url, type: "missed_call" },
    actions: [{ action: "open", title: "Call back" }],
  }));
}

// ── Group calls ("meetings") ──────────────────────────────────────────
async function showMeeting(p) {
  const d = p.data || {};
  return self.registration.showNotification(p.title || d.groupName || "Group call", base(p, {
    body: p.body || "A call started",
    tag: p.tag || `meet-${d.groupId}`,
    renotify: true,
    requireInteraction: true, // stays until answered, like a ringing call
    vibrate: RING_VIBRATE,
    data: { ...d, url: d.url || p.url, type: "meeting" },
    actions: [
      { action: "join", title: d.kind === "audio" ? "🎧 Join" : "🎥 Join" },
      { action: "dismiss", title: "Not now" },
    ],
  }));
}

// ── Live video ────────────────────────────────────────────────────────
async function showLive(p) {
  const d = p.data || {};
  return self.registration.showNotification(p.title || "Live now", base(p, {
    body: p.body ? `🔴 ${p.body}` : "🔴 Live now",
    tag: p.tag || `live-${d.liveId}`,
    renotify: true,
    data: { ...d, url: d.url || p.url, type: "live" },
    actions: [{ action: "watch", title: "▶ Watch" }],
  }));
}

// Pushes are handled one at a time, in arrival order, so quick back-to-back
// messages collapse correctly ("3 new messages") instead of racing.
let queue = Promise.resolve();

self.addEventListener("push", (event) => {
  const job = queue.then(() => handlePush(event));
  queue = job.catch(() => {});
  event.waitUntil(job);
});

function handlePush(event) {
  return (async () => {
      let p;
      try {
        p = event.data ? event.data.json() : {};
      } catch {
        p = { title: "SpringsCircle", body: event.data?.text() || "" };
      }
      const windows = await getWindows();
      broadcast(windows, { type: "PUSH_RECEIVED", payload: p });
      if (typeof p.data?.badge === "number") setBadge(p.data.badge);

      // When the app is on screen it shows the event itself — except Apple
      // devices, where every push must show a notification (mustShow).
      const quiet = hasVisibleWindow(windows) && !p.mustShow;

      switch (p.type) {
        case "call":
          return quiet ? undefined : showCall(p);
        case "call_cancel":
          return showCallCancel(p);
        case "meeting":
          return quiet ? undefined : showMeeting(p);
        case "meeting_ended":
          return closeTag(p.tag || `meet-${p.data?.groupId}`);
        case "live":
          return quiet ? undefined : showLive(p);
        case "live_ended":
          return closeTag(p.tag || `live-${p.data?.liveId}`);
        case "message":
          return quiet ? undefined : showMessage(p);
        default:
          if (quiet && p.type !== "announcement") return;
          return self.registration.showNotification(p.title || "SpringsCircle", base(p, {
            body: p.body || "",
            image: p.image,
            tag: p.tag || "notification",
            renotify: true,
            data: { ...(p.data || {}), url: p.url || "/notification", type: p.type || "notification" },
          }));
      }
    })().catch((e) => console.error("[push-sw] push handler failed", e));
}

/** Focus an existing app window and route it, or open a new one. */
async function openApp(url) {
  const target = new URL(url || "/", self.location.origin);
  const path = target.pathname + target.search;
  const windows = await getWindows();
  const appWindow = windows.find((c) => new URL(c.url).origin === self.location.origin);
  if (appWindow) {
    await appWindow.focus().catch(() => {});
    appWindow.postMessage({ type: "NAVIGATE", url: path });
    return appWindow;
  }
  return self.clients.openWindow(target.href);
}

self.addEventListener("notificationclick", (event) => {
  const n = event.notification;
  const d = n.data || {};
  n.close();

  event.waitUntil(
    (async () => {
      if (event.action === "dismiss") return;
      if (d.type === "call") {
        if (event.action === "decline") {
          if (d.declineUrl && d.declineToken) {
            await fetch(d.declineUrl, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ token: d.declineToken }),
            }).catch(() => {});
          }
          return;
        }
        const accept = event.action === "accept" ? "&accept=1" : "";
        return openApp(`/?incomingCall=${encodeURIComponent(d.callId)}${accept}`);
      }
      if (d.type === "meeting" && d.groupId) return openApp(`/groups/${d.groupId}?join=1`);
      if (d.type === "live" && d.liveId) return openApp(`/?live=${encodeURIComponent(d.liveId)}`);
      if (d.type === "message" && d.groupId) return openApp(`/groups/${d.groupId}`);
      if (d.type === "message" && d.senderId) return openApp(`/chatbox/${d.senderId}`);
      if (d.type === "missed_call" && d.senderId) return openApp(`/chatbox/${d.senderId}`);
      return openApp(d.url || "/notification");
    })()
  );
});

self.addEventListener("message", (event) => {
  const { type } = event.data || {};
  if (type === "SKIP_WAITING") self.skipWaiting();
  if (type === "CLEAR_CHAT_NOTIFICATIONS" && event.data.chatId) {
    // Opening a chat clears its pending notifications.
    event.waitUntil(closeTag(`chat-${event.data.chatId}`));
  }
  if (type === "CLEAR_GROUP_NOTIFICATIONS" && event.data.groupId) {
    event.waitUntil(closeTag(`group-${event.data.groupId}`));
  }
  if (type === "CLEAR_CALL_NOTIFICATION" && event.data.callId) {
    event.waitUntil(closeTag(`call-${event.data.callId}`));
  }
  if (type === "CLEAR_BADGE") setBadge(0);
});
