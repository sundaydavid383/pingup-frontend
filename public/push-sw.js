/* eslint-disable no-restricted-globals */
// push-sw.js — imported by the Workbox-generated sw.js (see vite.config.js
// `workbox.importScripts`). Handles everything that must work while no tab
// of SpringsCircle is open: messages, incoming calls, missed calls and
// announcements.

const ICON = "/icons/icon-192.png";
const CALL_VIBRATE = [500, 250, 500, 250, 500, 250, 500];

/** Visible, focused app windows (in-app UI already shows the event there). */
async function getWindows() {
  return self.clients.matchAll({ type: "window", includeUncontrolled: true });
}
function hasVisibleWindow(windows) {
  return windows.some((c) => c.visibilityState === "visible" && c.focused);
}

/** Tell every open tab about the event so badges/lists update instantly. */
function broadcast(windows, msg) {
  windows.forEach((c) => c.postMessage(msg));
}

async function showMessage(p, windows) {
  const tag = p.tag || "message";
  // Collapse several messages from the same chat into one notification.
  const existing = await self.registration.getNotifications({ tag });
  const prevCount = existing[0]?.data?.count || (existing.length ? 1 : 0);
  const count = prevCount + 1;
  const sender = p.data?.senderName || p.title;
  existing.forEach((n) => n.close());

  return self.registration.showNotification(sender, {
    body: count > 1 ? `${count} new messages · ${p.body}` : p.body,
    icon: p.icon || ICON,
    badge: ICON,
    tag,
    renotify: true,
    timestamp: p.timestamp || Date.now(),
    data: { ...p.data, url: p.url, type: "message", count },
    actions: [{ action: "open", title: "Reply" }],
  });
}

async function showCall(p) {
  const d = p.data || {};
  if (d.expiresAt && Date.parse(d.expiresAt) < Date.now()) return; // stale push
  return self.registration.showNotification(p.title || "Incoming call", {
    body: p.body || `Incoming ${d.callType || "audio"} call`,
    icon: p.icon || ICON,
    badge: ICON,
    tag: p.tag || `call-${d.callId}`,
    renotify: true,
    requireInteraction: true,
    vibrate: CALL_VIBRATE,
    timestamp: p.timestamp || Date.now(),
    data: { ...d, url: p.url, type: "call" },
    actions: [
      { action: "accept", title: "Answer" },
      { action: "decline", title: "Decline" },
    ],
  });
}

async function showCallCancel(p) {
  const d = p.data || {};
  const tag = p.tag || `call-${d.callId}`;
  const ringing = await self.registration.getNotifications({ tag });
  ringing.forEach((n) => n.close());
  if (!d.missed) return;
  return self.registration.showNotification(p.title || "Missed call", {
    body: p.body || "You missed a call",
    icon: p.icon || ICON,
    badge: ICON,
    tag,
    renotify: false,
    data: { ...d, url: p.url, type: "missed_call" },
    actions: [{ action: "open", title: "Call back" }],
  });
}

self.addEventListener("push", (event) => {
  event.waitUntil(
    (async () => {
      let p;
      try {
        p = event.data ? event.data.json() : {};
      } catch {
        p = { title: "SpringsCircle", body: event.data?.text() || "" };
      }
      const windows = await getWindows();
      broadcast(windows, { type: "PUSH_RECEIVED", payload: p });

      switch (p.type) {
        case "call":
          // The open app rings via the socket; only alert if nothing is visible.
          if (hasVisibleWindow(windows)) return;
          return showCall(p);
        case "call_cancel":
          return showCallCancel(p);
        case "message":
          if (hasVisibleWindow(windows)) return;
          return showMessage(p, windows);
        default:
          if (hasVisibleWindow(windows) && p.type !== "announcement") return;
          return self.registration.showNotification(p.title || "SpringsCircle", {
            body: p.body || "",
            icon: p.icon || ICON,
            badge: ICON,
            image: p.image,
            tag: p.tag || "notification",
            renotify: true,
            timestamp: p.timestamp || Date.now(),
            data: { ...(p.data || {}), url: p.url || "/notification", type: p.type || "notification" },
          });
      }
    })().catch((e) => console.error("[push-sw] push handler failed", e))
  );
});

/** Focus an existing app window and route it, or open a new one. */
async function openApp(url) {
  const target = new URL(url || "/", self.location.origin).href;
  const windows = await getWindows();
  const appWindow = windows.find((c) => new URL(c.url).origin === self.location.origin);
  if (appWindow) {
    await appWindow.focus().catch(() => {});
    appWindow.postMessage({ type: "NAVIGATE", url: new URL(target).pathname + new URL(target).search });
    return appWindow;
  }
  return self.clients.openWindow(target);
}

self.addEventListener("notificationclick", (event) => {
  const n = event.notification;
  const d = n.data || {};
  n.close();

  event.waitUntil(
    (async () => {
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
    event.waitUntil(
      self.registration
        .getNotifications({ tag: `chat-${event.data.chatId}` })
        .then((list) => list.forEach((n) => n.close()))
    );
  }
  if (type === "CLEAR_CALL_NOTIFICATION" && event.data.callId) {
    event.waitUntil(
      self.registration
        .getNotifications({ tag: `call-${event.data.callId}` })
        .then((list) => list.forEach((n) => n.close()))
    );
  }
});
