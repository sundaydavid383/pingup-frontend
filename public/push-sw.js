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
  // One notification per conversation. A shared "message" tag would make a
  // note from one person replace the note from another, and collapse their
  // counts together.
  const tag =
    p.tag ||
    (group
      ? `group-${d.groupId}`
      : d.chatId
      ? `chat-${d.chatId}`
      : d.senderId
      ? `chat-${d.senderId}`
      : "message");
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
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** Buzz again every few seconds while the call is still ringing. */
const RERING_EVERY_MS = 7000;
const RERING_TIMES = 4;

async function showCall(p) {
  const d = p.data || {};
  const expiresAt = d.expiresAt ? Date.parse(d.expiresAt) : Date.now() + 40_000;
  if (expiresAt < Date.now()) return; // stale push — the call is long over

  const tag = p.tag || `call-${d.callId}`;
  const options = base(p, {
    body: p.body || `Incoming ${d.callType || "audio"} call`,
    tag,
    renotify: true,
    requireInteraction: true,
    vibrate: CALL_VIBRATE,
    silent: false,
    data: { ...d, url: p.url, type: "call" },
    actions: [
      { action: "accept", title: "📞 Answer" },
      { action: "decline", title: "Decline" },
    ],
  });

  await self.registration.showNotification(p.title || "Incoming call", options);

  // A single notification buzzes once and goes quiet — easy to miss a call
  // that way. Re-showing the same tag with `renotify` makes the device alert
  // again, so it rings for as long as the caller is waiting. Answering,
  // declining or the caller hanging up closes the tag, which ends the loop.
  for (let i = 0; i < RERING_TIMES; i++) {
    await sleep(RERING_EVERY_MS);
    if (Date.now() >= expiresAt) break;
    const live = await self.registration.getNotifications({ tag });
    if (!live.length) break; // dismissed, answered, or cancelled
    const windows = await getWindows();
    if (hasVisibleWindow(windows)) break; // they're in the app; it rings there
    await self.registration.showNotification(p.title || "Incoming call", {
      ...options,
      timestamp: Date.now(),
    });
  }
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

// Messages are handled one at a time, in arrival order, so quick back-to-back
// notes collapse correctly ("3 new messages") instead of racing each other for
// the same tag. Everything else runs straight away — in particular a ringing
// call holds its notification open for the whole ring, and a "call cancelled"
// push must not have to wait behind it.
let messageQueue = Promise.resolve();

self.addEventListener("push", (event) => {
  event.waitUntil(handlePush(event).catch((e) => console.error("[push-sw] push handler failed", e)));
});

async function handlePush(event) {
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
    case "message": {
      if (quiet) return undefined;
      const job = messageQueue.then(() => showMessage(p));
      messageQueue = job.catch(() => {});
      return job;
    }
    default:
      if (quiet && p.type !== "announcement") return undefined;
      return self.registration.showNotification(p.title || "SpringsCircle", base(p, {
        body: p.body || "",
        image: p.image,
        tag: p.tag || "notification",
        renotify: true,
        data: { ...(p.data || {}), url: p.url || "/notification", type: p.type || "notification" },
      }));
  }
}

/** Focus an existing app window and route it, or open a new one. */
async function openApp(url, extraMessage = null) {
  const target = new URL(url || "/", self.location.origin);
  const path = target.pathname + target.search;
  const windows = await getWindows();
  const ours = windows.filter((c) => {
    try { return new URL(c.url).origin === self.location.origin; } catch { return false; }
  });
  // Prefer a window the person was already looking at.
  const appWindow =
    ours.find((c) => c.visibilityState === "visible") || ours[0];

  if (appWindow) {
    await appWindow.focus().catch(() => {});
    if (extraMessage) appWindow.postMessage(extraMessage);
    else appWindow.postMessage({ type: "NAVIGATE", url: path });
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
        const accepting = event.action === "accept";
        const accept = accepting ? "&accept=1" : "";
        // A window that's already running doesn't need a navigation — telling
        // it the call id answers in place, without losing where they were.
        return openApp(
          `/?incomingCall=${encodeURIComponent(d.callId)}${accept}`,
          { type: "CALL_FROM_NOTIFICATION", callId: d.callId, accept: accepting }
        );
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
