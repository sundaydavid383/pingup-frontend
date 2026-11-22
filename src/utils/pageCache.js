// utils/pageCache.js — remember a page's data and scroll position while you
// move around the app, so coming back to it is instant and you land exactly
// where you left off (no refetch, no jump to a random post).
//
//   readCache(key, ttlMs) / writeCache(key, data) / clearCache(key)
//   useScrollMemory(key, { ref, ready })
//
// Data lives in memory (fast, survives route changes) with a sessionStorage
// copy (survives a page reload in the same tab). The refresh button is the
// way to get fresh data before the cache time runs out.
import { useEffect, useLayoutEffect, useRef } from "react";

const mem = new Map();
const PREFIX = "pc:";

export function readCache(key, ttlMs) {
  let entry = mem.get(key);
  if (!entry) {
    try {
      const raw = sessionStorage.getItem(PREFIX + key);
      if (raw) entry = JSON.parse(raw);
      if (entry) mem.set(key, entry);
    } catch { /* storage blocked */ }
  }
  if (!entry || (ttlMs && Date.now() - entry.savedAt > ttlMs)) return null;
  return entry.data;
}

export function writeCache(key, data) {
  const entry = { savedAt: mem.get(key)?.savedAt || Date.now(), data };
  mem.set(key, entry);
  try {
    sessionStorage.setItem(PREFIX + key, JSON.stringify(entry));
  } catch { /* storage full — memory copy still works */ }
}

/** Start the cache clock again (after a real fetch from the server). */
export function stampCache(key) {
  const entry = mem.get(key);
  if (entry) entry.savedAt = Date.now();
}

export function clearCache(key) {
  mem.delete(key);
  mem.delete(`scroll:${key}`);
  try {
    sessionStorage.removeItem(PREFIX + key);
    sessionStorage.removeItem(`${PREFIX}scroll:${key}`);
  } catch { /* ignore */ }
}

/** The app's main scrolling area (see pages/Layout.jsx). */
export const getScrollRoot = () => document.querySelector("[data-scroll-root]");

const readScroll = (key) => {
  const v = mem.get(`scroll:${key}`);
  if (typeof v === "number") return v;
  try {
    const s = sessionStorage.getItem(`${PREFIX}scroll:${key}`);
    return s ? Number(s) : null;
  } catch {
    return null;
  }
};

/**
 * Saves the scroll position of `ref.current` (or the app's main scroll area)
 * and restores it once `ready` is true — retrying until the content is tall
 * enough, since images keep loading for a moment after the list renders.
 */
export function useScrollMemory(key, { ref, ready }) {
  const restored = useRef(false);

  // Save while scrolling (throttled to one write per frame).
  useEffect(() => {
    const el = ref?.current || getScrollRoot();
    if (!el) return;
    let frame = 0;
    const onScroll = () => {
      if (frame || !restored.current) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        mem.set(`scroll:${key}`, el.scrollTop);
        try { sessionStorage.setItem(`${PREFIX}scroll:${key}`, String(el.scrollTop)); } catch { /* ignore */ }
      });
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      el.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, [key, ref]);

  // Restore once, after the content has rendered.
  useLayoutEffect(() => {
    if (!ready || restored.current) return;
    const el = ref?.current || getScrollRoot();
    const target = readScroll(key);
    if (!el || !target) {
      restored.current = true;
      return;
    }
    let tries = 0;
    let frame = 0;
    const attempt = () => {
      const max = el.scrollHeight - el.clientHeight;
      el.scrollTop = Math.min(target, Math.max(0, max));
      // Content still growing (images loading)? Try again for up to ~1.5s.
      if (max < target && tries++ < 90) frame = requestAnimationFrame(attempt);
      else restored.current = true;
    };
    // Wait a frame: the layout resets the shared scroll area to the top when a
    // page opens (its effect runs after ours), so restoring must come last.
    frame = requestAnimationFrame(attempt);
    // Never block saving forever, even if the page is shorter now.
    const t = setTimeout(() => { restored.current = true; }, 1600);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(t);
    };
  }, [key, ref, ready]);

  /** Forget the saved position (e.g. after a refresh) and go to the top. */
  return {
    resetScroll(behavior = "smooth") {
      mem.set(`scroll:${key}`, 0);
      try { sessionStorage.setItem(`${PREFIX}scroll:${key}`, "0"); } catch { /* ignore */ }
      (ref?.current || getScrollRoot())?.scrollTo({ top: 0, behavior });
    },
  };
}
