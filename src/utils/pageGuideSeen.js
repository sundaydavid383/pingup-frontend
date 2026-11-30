import axiosBase from "./axiosBase";

/**
 * Which page guides an account has already been shown.
 *
 * A guide is a once-in-a-lifetime thing per USER, not per device: signing in
 * on a new phone, or clearing the browser, must not replay a tour the person
 * already walked through. The record therefore lives on the account
 * (GET/POST /api/settings/page-guides) and localStorage is only a mirror —
 * it exists so a repeat visit on this device can answer instantly instead of
 * flashing a guide while the request is in flight.
 */

const MIRROR_PREFIX = "springscircle:page-guide:seen:v2:";
const PENDING_PREFIX = "springscircle:page-guide:pending:v2:";
const LEGACY_PREFIX = "springscircle:page-guide:v1:";

const mirrorKey = (userId) => `${MIRROR_PREFIX}${userId}`;
const pendingKey = (userId) => `${PENDING_PREFIX}${userId}`;

/* One in-memory cache per signed-in user, so repeated navigations within a
   session don't re-ask the server. */
let cacheUserId = null;
let cacheSet = new Set();
let cacheRequest = null;

const readList = (key) => {
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((id) => typeof id === "string") : [];
  } catch {
    return [];
  }
};

const writeList = (key, ids) => {
  try {
    if (ids.length) localStorage.setItem(key, JSON.stringify([...new Set(ids)]));
    else localStorage.removeItem(key);
  } catch {
    /* private mode / quota — the server copy is the one that matters */
  }
};

/* Guides this device recorded under the old per-guide v1 keys, so people who
   already dismissed a tour here don't meet it again on the way to the server
   becoming the source of truth. */
const readLegacy = (userId) => {
  const prefix = `${LEGACY_PREFIX}${userId}:`;
  const found = [];
  try {
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key?.startsWith(prefix) && localStorage.getItem(key) === "1") {
        found.push(key.slice(prefix.length));
      }
    }
  } catch {
    /* ignore */
  }
  return found;
};

const resetCache = (userId) => {
  cacheUserId = userId;
  cacheRequest = null;
  const legacy = readLegacy(userId);
  cacheSet = new Set([...readList(mirrorKey(userId)), ...readList(pendingKey(userId)), ...legacy]);
  if (legacy.length) {
    // Carry the old device-only record forward, and queue it for the account.
    writeList(mirrorKey(userId), [...cacheSet]);
    writeList(pendingKey(userId), [...new Set([...readList(pendingKey(userId)), ...legacy])]);
  }
};

const ensureCache = (userId) => {
  if (cacheUserId !== userId) resetCache(userId);
};

/** Push anything recorded while offline (or before the account answered). */
const flushPending = async (userId) => {
  const pending = readList(pendingKey(userId));
  if (!pending.length) return;
  try {
    await axiosBase.post("/api/settings/page-guides", { guideIds: pending });
    writeList(pendingKey(userId), []);
  } catch {
    /* stays queued for the next load */
  }
};

/**
 * True when this device already knows the guide was shown. Synchronous, so
 * the common "seen it" case never flashes the guide.
 */
export const hasSeenGuideLocally = (userId, guideId) => {
  if (!userId || !guideId) return false;
  ensureCache(userId);
  return cacheSet.has(guideId);
};

/**
 * The account's full set of seen guides. Resolves from the server when it
 * can; falls back to this device's mirror when the request fails, so being
 * offline degrades to the old per-device behaviour instead of breaking.
 */
export const loadSeenGuides = (userId) => {
  if (!userId) return Promise.resolve(new Set());
  ensureCache(userId);
  if (cacheRequest) return cacheRequest;

  cacheRequest = axiosBase
    .get("/api/settings/page-guides")
    .then(({ data }) => {
      const seen = Array.isArray(data?.seen) ? data.seen : [];
      // Union, never replace: a guide this device just recorded may not have
      // reached the account yet.
      cacheSet = new Set([...cacheSet, ...seen]);
      writeList(mirrorKey(userId), [...cacheSet]);
      flushPending(userId);
      return cacheSet;
    })
    .catch(() => {
      cacheRequest = null; // let a later navigation try again
      return cacheSet;
    });

  return cacheRequest;
};

/**
 * Record that the guide has now been shown — on the account, for good.
 * Optimistic: the local answer updates immediately and the write is queued if
 * the request fails, so a dropped connection can't resurrect the guide.
 */
export const markGuideSeen = (userId, guideId) => {
  if (!userId || !guideId) return;
  ensureCache(userId);
  if (cacheSet.has(guideId)) return;

  cacheSet.add(guideId);
  writeList(mirrorKey(userId), [...cacheSet]);
  writeList(pendingKey(userId), [...new Set([...readList(pendingKey(userId)), guideId])]);

  axiosBase
    .post("/api/settings/page-guides", { guideId })
    .then(() => {
      writeList(
        pendingKey(userId),
        readList(pendingKey(userId)).filter((id) => id !== guideId)
      );
    })
    .catch(() => {
      /* stays queued; flushed on the next loadSeenGuides */
    });
};

/** Called on sign-out so the next account starts from its own record. */
export const clearSeenGuideCache = () => {
  cacheUserId = null;
  cacheSet = new Set();
  cacheRequest = null;
};
