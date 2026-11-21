// utils/impressions.js
// Tracks which feed posts the user actually saw (≥50% on screen for ≥0.8s)
// and for how long, then sends them to the server in small batches.
// The feed ranker uses this to show fresh posts on refresh and to learn
// what the user lingers on. Fire-and-forget: failures never affect the UI.
import axiosBase from "./axiosBase";

const MIN_VISIBLE_MS = 800;
const FLUSH_EVERY_MS = 10_000;
const MAX_BATCH = 50;

const visible = new Map();   // element -> { postId, since }
const pending = new Map();   // postId -> { dwellMs, newView }
const viewedThisPage = new Set(); // posts already counted as a view this page load
let observer = null;

function record(postId, ms) {
  if (ms < MIN_VISIBLE_MS) return;
  const cur = pending.get(postId) || { dwellMs: 0, newView: false };
  cur.dwellMs += ms;
  if (!viewedThisPage.has(postId)) {
    viewedThisPage.add(postId);
    cur.newView = true;
  }
  pending.set(postId, cur);
}

/** Close every open on-screen segment (keeps tracking; restarts the clock). */
function checkpoint() {
  const now = performance.now();
  for (const [el, v] of visible) {
    record(v.postId, now - v.since);
    visible.set(el, { postId: v.postId, since: now });
  }
}

function flush({ unloading = false } = {}) {
  if (pending.size === 0) return;
  const token = localStorage.getItem("token");
  if (!token) { pending.clear(); return; }

  const items = [...pending.entries()]
    .slice(0, MAX_BATCH)
    .map(([postId, v]) => ({ postId, dwellMs: Math.round(v.dwellMs), newView: v.newView }));
  items.forEach((it) => pending.delete(it.postId));

  if (unloading) {
    // keepalive lets the request finish while the page is closing.
    const base = import.meta.env.VITE_SERVER || "";
    fetch(`${base}api/posts/impressions`, {
      method: "POST",
      keepalive: true,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ items }),
    }).catch(() => {});
  } else {
    axiosBase.post("/api/posts/impressions", { items }).catch(() => {});
  }
}

function init() {
  if (observer || typeof IntersectionObserver === "undefined") return observer;

  observer = new IntersectionObserver(
    (entries) => {
      const now = performance.now();
      for (const e of entries) {
        const postId = e.target.dataset.impressionId;
        if (!postId) continue;
        const onScreen = e.isIntersecting && e.intersectionRatio >= 0.5 && document.visibilityState === "visible";
        if (onScreen) {
          if (!visible.has(e.target)) visible.set(e.target, { postId, since: now });
        } else if (visible.has(e.target)) {
          record(postId, now - visible.get(e.target).since);
          visible.delete(e.target);
        }
      }
    },
    { threshold: [0, 0.5] }
  );

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      checkpoint();
      flush({ unloading: true });
    } else {
      // Don't count time spent in another tab.
      const now = performance.now();
      for (const [el, v] of visible) visible.set(el, { postId: v.postId, since: now });
    }
  });
  window.addEventListener("pagehide", () => { checkpoint(); flush({ unloading: true }); });
  setInterval(() => { checkpoint(); flush(); }, FLUSH_EVERY_MS);

  return observer;
}

/** Start tracking a post element. Returns a cleanup function. */
export function trackImpression(el, postId) {
  const obs = init();
  if (!obs || !el || !postId) return () => {};
  el.dataset.impressionId = String(postId);
  obs.observe(el);
  return () => {
    const v = visible.get(el);
    if (v) { record(v.postId, performance.now() - v.since); visible.delete(el); }
    obs.unobserve(el);
  };
}
