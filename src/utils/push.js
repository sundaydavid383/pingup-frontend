// utils/push.js — the one place that talks to PushManager + /api/subscribe.
import axiosBase from "./axiosBase";

const VAPID_PUBLIC_KEY = import.meta.env.VITE_PUBLIC_VAPID_KEY;
const SW_READY_TIMEOUT = 10_000;

export const isPushSupported = () =>
  typeof window !== "undefined" &&
  "Notification" in window &&
  "serviceWorker" in navigator &&
  "PushManager" in window;

export const getPermission = () =>
  typeof Notification !== "undefined" ? Notification.permission : "unsupported";

function urlBase64ToUint8Array(base64String) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

async function swReady() {
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise((_, rej) => setTimeout(() => rej(new Error("Service worker not ready")), SW_READY_TIMEOUT)),
  ]);
}

export async function getSubscription() {
  if (!isPushSupported()) return null;
  try {
    const reg = await swReady();
    return await reg.pushManager.getSubscription();
  } catch {
    return null;
  }
}

/**
 * Make sure this device has a push subscription registered to the logged-in
 * user. Never prompts — only works when permission is already granted.
 * Safe to call on every app load (the server upserts by endpoint).
 */
export async function syncSubscription() {
  if (!isPushSupported() || getPermission() !== "granted" || !VAPID_PUBLIC_KEY) return false;
  try {
    const reg = await swReady();
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
      });
    }
    await axiosBase.post("/api/subscribe", sub.toJSON());
    return true;
  } catch (err) {
    console.warn("Push sync failed:", err.message);
    return false;
  }
}

/** Ask for permission (call from a click handler) and register this device. */
export async function enablePush() {
  if (!isPushSupported()) return { ok: false, reason: "unsupported" };
  if (!VAPID_PUBLIC_KEY) return { ok: false, reason: "not_configured" };
  if (getPermission() === "denied") return { ok: false, reason: "blocked" };
  const result = await Notification.requestPermission();
  if (result !== "granted") return { ok: false, reason: result === "denied" ? "blocked" : "dismissed" };
  const ok = await syncSubscription();
  return ok ? { ok: true } : { ok: false, reason: "subscribe_failed" };
}

/** Stop push on this device only. */
export async function disablePush() {
  const sub = await getSubscription();
  if (!sub) return;
  try {
    await axiosBase.delete("/api/notifications/push-unsubscribe", { data: { endpoint: sub.endpoint } });
  } catch {
    /* server may already have dropped it */
  }
  await sub.unsubscribe().catch(() => {});
}

/** On logout: detach this device from the account so the next person doesn't get our pushes. */
export async function detachDeviceOnLogout() {
  // Capture the token now — logout clears it from storage immediately.
  const token = localStorage.getItem("token");
  if (!token) return;
  const sub = await getSubscription();
  if (!sub) return;
  try {
    await axiosBase.delete("/api/notifications/push-unsubscribe", {
      data: { endpoint: sub.endpoint },
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch {
    /* ignore */
  }
}

/** Ask the SW to clear pending notifications (e.g. when a chat is opened). */
export function postToServiceWorker(message) {
  navigator.serviceWorker?.controller?.postMessage(message);
}

export const browserName = () => {
  const ua = navigator.userAgent;
  if (/Edg\//.test(ua)) return "edge";
  if (/OPR\//.test(ua)) return "opera";
  if (/Firefox\//.test(ua)) return "firefox";
  if (/Safari\//.test(ua) && !/Chrome\//.test(ua)) return "safari";
  return "chrome";
};

export const isIOSNotInstalled = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) &&
  !window.matchMedia?.("(display-mode: standalone)").matches;
