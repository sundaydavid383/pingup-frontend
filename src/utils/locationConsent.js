// utils/locationConsent.js — our own ask, before the browser's.
//
// A cold navigator.geolocation call makes the browser throw up its permission
// panel with no explanation at all, at whatever moment our code happens to
// run. People decline that, and a decline is close to permanent: the panel
// never comes back on its own, and clearing it means digging through site
// settings. So nothing in the app prompts directly any more. Code that wants
// a position calls `wantLocation()`, which raises an in-app bar explaining
// what we use it for; only when someone presses Allow there do we touch
// navigator.geolocation and let the browser panel appear.

import { browserName } from "./push";

const CONSENT_KEY = "sc:location-consent"; // our side of the agreement
const COORDS_KEY = "sc:location-last"; // last resolved place
const WANTED_EVENT = "sc:location-wanted";
const CONSENT_EVENT = "sc:location-consent-changed";

/** "Not now" keeps quiet for a week rather than for ever. */
const SNOOZE_MS = 7 * 24 * 60 * 60 * 1000;
/** A city doesn't change often; re-resolving on every feed load is waste. */
export const COORDS_TTL = 6 * 60 * 60 * 1000;

/* ── Capability ──────────────────────────────────────────────────────── */

export const hasGeolocation = () =>
  typeof navigator !== "undefined" && !!navigator.geolocation;

/** Geolocation needs a secure origin, same as the microphone. */
export const isSecureForLocation = () =>
  typeof window !== "undefined" &&
  (window.isSecureContext ||
    window.location.protocol === "https:" ||
    ["localhost", "127.0.0.1"].includes(window.location.hostname));

/**
 * The browser's own state, without prompting:
 * "granted" | "denied" | "prompt" | "unknown".
 * Safari doesn't expose geolocation to the Permissions API, hence "unknown".
 */
export async function queryLocationPermission() {
  if (!navigator.permissions?.query) return "unknown";
  try {
    const status = await navigator.permissions.query({ name: "geolocation" });
    return status.state;
  } catch {
    return "unknown";
  }
}

/** Fires `handler` when the browser-level permission changes elsewhere
 *  (site settings, another tab). Returns an unsubscribe. */
export function onPermissionChange(handler) {
  if (!navigator.permissions?.query) return () => {};
  let status = null;
  const onChange = () => handler(status.state);
  navigator.permissions
    .query({ name: "geolocation" })
    .then((s) => {
      status = s;
      s.addEventListener?.("change", onChange);
    })
    .catch(() => {});
  return () => status?.removeEventListener?.("change", onChange);
}

/* ── Our own record ──────────────────────────────────────────────────── */

/** @returns {{state: "unset"|"accepted"|"snoozed"|"declined", at?: number, until?: number}} */
export function readConsent() {
  try {
    const raw = JSON.parse(localStorage.getItem(CONSENT_KEY) || "null");
    if (!raw?.state) return { state: "unset" };
    // An expired snooze is simply unset again.
    if (raw.state === "snoozed" && (raw.until || 0) < Date.now()) {
      return { state: "unset" };
    }
    return raw;
  } catch {
    return { state: "unset" };
  }
}

function writeConsent(next) {
  try {
    localStorage.setItem(CONSENT_KEY, JSON.stringify(next));
  } catch {
    /* private mode — the bar just asks again next session */
  }
  window.dispatchEvent(new CustomEvent(CONSENT_EVENT, { detail: next }));
}

export const acceptConsent = () => writeConsent({ state: "accepted", at: Date.now() });
export const snoozeConsent = () =>
  writeConsent({ state: "snoozed", at: Date.now(), until: Date.now() + SNOOZE_MS });
export const declineConsent = () => writeConsent({ state: "declined", at: Date.now() });
/** Used by Settings, so "turn location on" can ask again after a decline. */
export const resetConsent = () => writeConsent({ state: "unset", at: Date.now() });

export function onConsentChange(handler) {
  const fn = (e) => handler(e.detail || readConsent());
  window.addEventListener(CONSENT_EVENT, fn);
  return () => window.removeEventListener(CONSENT_EVENT, fn);
}

/* ── The last place we resolved ──────────────────────────────────────── */

export function readCachedCoords() {
  try {
    const raw = JSON.parse(localStorage.getItem(COORDS_KEY) || "null");
    return raw && typeof raw.latitude === "number" ? raw : null;
  } catch {
    return null;
  }
}

export function cacheCoords(data) {
  try {
    localStorage.setItem(COORDS_KEY, JSON.stringify({ ...data, at: Date.now() }));
  } catch {
    /* ignore */
  }
}

export const coordsAreFresh = (cached, ttl = COORDS_TTL) =>
  Boolean(cached?.at && Date.now() - cached.at < ttl);

/* ── "Something needs a position" ────────────────────────────────────── */

/**
 * Ask the consent bar to appear. Safe to call as often as you like: the bar
 * decides whether there's anything to ask, and stays away when permission is
 * already settled or the ask was snoozed.
 *
 * @param {string} reason  which feature wants it — shown in the bar
 */
export function wantLocation(reason = "feed") {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(WANTED_EVENT, { detail: { reason } }));
}

export function onLocationWanted(handler) {
  const fn = (e) => handler(e.detail || { reason: "feed" });
  window.addEventListener(WANTED_EVENT, fn);
  return () => window.removeEventListener(WANTED_EVENT, fn);
}

/* ── Reading a position ──────────────────────────────────────────────── */

/**
 * One position, as a promise. This is the call that makes the browser's
 * permission panel appear, so only the consent bar should reach for it —
 * everything else goes through `wantLocation()`.
 */
export function getPositionOnce({ timeout = 15000, highAccuracy = false } = {}) {
  return new Promise((resolve, reject) => {
    if (!hasGeolocation()) {
      reject(Object.assign(new Error("unsupported"), { code: -1 }));
      return;
    }
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: highAccuracy,
      timeout,
      maximumAge: 60000,
    });
  });
}

/** @returns {"denied"|"unavailable"|"timeout"|"insecure"|"unsupported"|"failed"} */
export function classifyLocationError(err) {
  if (!hasGeolocation()) return "unsupported";
  if (!isSecureForLocation()) return "insecure";
  switch (err?.code) {
    case 1:
      return "denied"; // PERMISSION_DENIED
    case 2:
      return "unavailable"; // POSITION_UNAVAILABLE
    case 3:
      return "timeout";
    default:
      return "failed";
  }
}

/* ── What we actually use it for ─────────────────────────────────────── */

/**
 * Honest, specific, and short. Vague copy ("to improve your experience") is
 * exactly what trains people to refuse, so each line below names a real
 * feature that reads `currentCity` or the stored coordinates.
 */
export const LOCATION_USES = [
  "Show posts and testimonies from believers in your own city.",
  "Suggest members and groups near you to connect with.",
  "Fill in your city on your profile, so you don't have to type it.",
];

/** One line naming whichever feature asked, for the bar's opening sentence. */
export const REASON_TEXT = {
  feed: "to find posts and members near you",
  discover: "to suggest people and groups in your area",
  profile: "to fill in the city on your profile",
  settings: "to keep your city up to date",
};

/* ── Unblocking a refusal, per browser ───────────────────────────────── */

const DESKTOP_STEPS = {
  chrome: [
    "Click the icon just left of the web address (a 🔒 or a slider icon).",
    "Open “Site settings”.",
    "Set Location to “Allow”.",
    "Come back to this tab and reload the page.",
  ],
  edge: [
    "Click the 🔒 icon left of the web address.",
    "Open “Permissions for this site”.",
    "Set Location to “Allow”.",
    "Return to this tab and reload the page.",
  ],
  firefox: [
    "Click the 🔒 icon left of the web address.",
    "Find “Access your location” and clear the Blocked setting.",
    "Reload this tab.",
  ],
  safari: [
    "In the menu bar choose Safari → Settings → Websites.",
    "Pick Location in the sidebar.",
    "Set this site to “Allow”.",
    "Reload this tab.",
  ],
  opera: [
    "Click the 🔒 icon left of the web address.",
    "Set Location to “Allow”.",
    "Reload this tab.",
  ],
};

const ANDROID_STEPS = [
  "Tap the 🔒 or ⚙ icon beside the web address.",
  "Tap “Permissions”, then turn Location on.",
  "Reload the page.",
  "Still blocked? Android Settings → Apps → your browser → Permissions, and allow Location there too.",
];

const IOS_STEPS = [
  "Tap “aA” or the ⚙ icon beside the web address in Safari.",
  "Tap “Website Settings”, then set Location to “Allow”.",
  "Reload the page.",
  "Still nothing? iPhone Settings → Privacy & Security → Location Services, and make sure Safari is allowed.",
];

const isIOS = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) ||
  (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

/** Everything the bar needs to explain a failure. */
export function locationGuidance(reason) {
  const android = /android/i.test(navigator.userAgent);
  const steps = isIOS()
    ? IOS_STEPS
    : android
    ? ANDROID_STEPS
    : DESKTOP_STEPS[browserName()] || DESKTOP_STEPS.chrome;

  switch (reason) {
    case "denied":
      return {
        title: "Location is blocked for this site",
        text: "Your browser is refusing the request, so it won't ask again on its own. Here's how to clear it:",
        steps,
        retry: "I've allowed it — try again",
      };
    case "unavailable":
      return {
        title: "Couldn't get a fix",
        text: "Your device couldn't work out where it is. This is usually indoors or with location services switched off at the system level. Turn on Location in your device settings and try again.",
        steps: [],
        retry: "Try again",
      };
    case "timeout":
      return {
        title: "That took too long",
        text: "The request timed out before your device found a position. Near a window or with Wi-Fi on it's usually quicker.",
        steps: [],
        retry: "Try again",
      };
    case "insecure":
      return {
        title: "Location needs a secure connection",
        text: "Browsers only share a position over HTTPS. Open this site at its https:// address and it will work.",
        steps: [],
        retry: null,
      };
    case "unsupported":
      return {
        title: "This browser can't share a location",
        text: "You can still set your city by hand in Settings → Personal info.",
        steps: [],
        retry: null,
      };
    default:
      return {
        title: "That didn't work",
        text: "Something stopped us reading your position. Reload the page and try once more.",
        steps: [],
        retry: "Try again",
      };
  }
}
