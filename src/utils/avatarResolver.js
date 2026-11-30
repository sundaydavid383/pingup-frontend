// utils/avatarResolver.js
//
// Finds a user's real profile photo when the user object we were handed
// doesn't carry one (socket payloads, lean server populates, cached data…).
//
//  • Requests are batched: every avatar that mounts in the same tick shares one
//    GET /api/user/avatars?ids=… call.
//  • Answers are cached for the session, so each person is looked up once.
//  • A network failure is retried up to MAX_ATTEMPTS times with backoff, and
//    again whenever the device comes back online.
//  • Only a definite answer from the server ("this account has no photo") or
//    MAX_ATTEMPTS failures produce the "none" state that shows initials.
import axiosBase from "./axiosBase";

export const MAX_ATTEMPTS = 5;
const BATCH_DELAY_MS = 30;
const BACKOFF_MS = [1000, 2000, 4000, 8000, 15000];

/** id -> { status: 'pending'|'found'|'none'|'failed', url, attempts } */
const cache = new Map();
const listeners = new Map(); // id -> Set(fn)
let queue = new Set();
let timer = null;

const notify = (id) => listeners.get(id)?.forEach((fn) => fn(cache.get(id)));

function schedule() {
  if (timer) return;
  timer = setTimeout(flush, BATCH_DELAY_MS);
}

async function flush() {
  timer = null;
  const ids = [...queue].slice(0, 100);
  ids.forEach((id) => queue.delete(id));
  if (queue.size) schedule(); // more than one batch's worth

  if (!ids.length) return;
  try {
    const { data } = await axiosBase.get("/api/user/avatars", { params: { ids: ids.join(",") }, timeout: 10000 });
    const avatars = data?.avatars || {};
    for (const id of ids) {
      const a = avatars[id];
      cache.set(id, a?.url
        ? { status: "found", url: a.url, bg: a.bg, attempts: 0 }
        : { status: "none", url: "", attempts: 0 });
      notify(id);
    }
  } catch {
    for (const id of ids) {
      const entry = cache.get(id) || { attempts: 0 };
      const attempts = (entry.attempts || 0) + 1;
      if (attempts >= MAX_ATTEMPTS) {
        cache.set(id, { status: "failed", url: "", attempts });
        notify(id);
      } else {
        cache.set(id, { status: "pending", url: "", attempts });
        setTimeout(() => { queue.add(id); schedule(); }, BACKOFF_MS[attempts - 1]);
      }
    }
  }
}

/** Ask for a user's photo. Returns the current cache entry (may be pending). */
export function resolveAvatar(id) {
  if (!id) return { status: "none", url: "" };
  const key = String(id);
  const hit = cache.get(key);
  if (hit) return hit;
  const entry = { status: "pending", url: "", attempts: 0 };
  cache.set(key, entry);
  queue.add(key);
  schedule();
  return entry;
}

export function subscribeAvatar(id, fn) {
  const key = String(id);
  if (!listeners.has(key)) listeners.set(key, new Set());
  listeners.get(key).add(fn);
  return () => listeners.get(key)?.delete(fn);
}

/** Remember a photo we learned some other way (e.g. a full profile fetch). */
export function primeAvatar(id, url) {
  if (!id || !url) return;
  cache.set(String(id), { status: "found", url, attempts: 0 });
  notify(String(id));
}

// Coming back online: give every failed lookup another full set of tries.
if (typeof window !== "undefined") {
  window.addEventListener("online", () => {
    for (const [id, entry] of cache) {
      if (entry.status === "failed") {
        cache.set(id, { status: "pending", url: "", attempts: 0 });
        queue.add(id);
      }
    }
    if (queue.size) schedule();
  });
}
