// utils/mediaPermissions.js — what's standing between someone and a call,
// and the actual steps to clear it on the browser they're using.
import { browserName } from "./push";

/** Microphone and camera need a secure origin. localhost counts. */
export const isSecureForMedia = () =>
  typeof window !== "undefined" &&
  (window.isSecureContext ||
    location.protocol === "https:" ||
    ["localhost", "127.0.0.1"].includes(location.hostname));

export const hasMediaSupport = () =>
  typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia;

const isIOS = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) ||
  // iPadOS 13+ reports itself as a Mac with touch.
  (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

/**
 * Current browser-level state without prompting: "granted" | "denied" |
 * "prompt" | "unknown". Firefox and Safari don't expose the microphone
 * permission to the Permissions API, hence "unknown".
 */
export async function queryMediaPermission(kind = "microphone") {
  if (!navigator.permissions?.query) return "unknown";
  try {
    const status = await navigator.permissions.query({ name: kind });
    return status.state;
  } catch {
    return "unknown";
  }
}

/** Is there a mic (or camera) on this device at all? */
export async function hasDevice(kind = "audioinput") {
  if (!navigator.mediaDevices?.enumerateDevices) return true; // can't tell — assume yes
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.some((d) => d.kind === kind);
  } catch {
    return true;
  }
}

/**
 * Turn a getUserMedia rejection into one of our guidance reasons.
 * @returns {"denied"|"missing"|"busy"|"insecure"|"unsupported"|"failed"}
 */
export function classifyMediaError(err, { needsVideo = false } = {}) {
  if (!hasMediaSupport()) return "unsupported";
  if (!isSecureForMedia()) return "insecure";
  switch (err?.name) {
    case "NotAllowedError":
    case "SecurityError":
    case "PermissionDeniedError":
      return "denied";
    case "NotFoundError":
    case "DevicesNotFoundError":
      return "missing";
    case "NotReadableError":
    case "TrackStartError":
      return "busy";
    case "OverconstrainedError":
      return needsVideo ? "missing" : "failed";
    default:
      return "failed";
  }
}

/* ── Browser-specific unblock steps ──────────────────────────────────── */

const DESKTOP_STEPS = {
  chrome: [
    "Click the icon just left of the web address (a 🔒 or a slider icon).",
    "Open “Site settings”.",
    "Set Microphone — and Camera for video calls — to “Allow”.",
    "Come back to this tab and try the call again.",
  ],
  edge: [
    "Click the 🔒 icon left of the web address.",
    "Open “Permissions for this site”.",
    "Set Microphone — and Camera for video calls — to “Allow”.",
    "Return to this tab and call again.",
  ],
  firefox: [
    "Click the 🔒 icon left of the web address.",
    "Find “Use the Microphone” (and Camera) and clear the Blocked setting.",
    "Reload this tab, then call again.",
  ],
  safari: [
    "In the menu bar choose Safari → Settings → Websites.",
    "Pick Microphone (then Camera) in the sidebar.",
    "Set this site to “Allow”.",
    "Reload this tab and call again.",
  ],
  opera: [
    "Click the 🔒 icon left of the web address.",
    "Set Microphone — and Camera for video calls — to “Allow”.",
    "Reload this tab and call again.",
  ],
};

const ANDROID_STEPS = [
  "Tap the 🔒 or ⚙ icon beside the web address.",
  "Tap “Permissions”.",
  "Turn Microphone on — and Camera for video calls.",
  "Come back and try the call again.",
  "Still blocked? Android Settings → Apps → your browser → Permissions, and allow Microphone there too.",
];

const IOS_STEPS = [
  "Tap “aA” or the ⚙ icon beside the web address in Safari.",
  "Tap “Website Settings”.",
  "Set Microphone — and Camera for video calls — to “Allow”.",
  "Reload the page, then try the call again.",
  "Still silent? iPhone Settings → Safari → Microphone, and allow it for this site.",
];

/**
 * Everything the permission modal needs for a given reason.
 * @param {string} reason  from classifyMediaError
 * @param {{video?: boolean}} opts
 */
export function mediaGuidance(reason, { video = false } = {}) {
  const media = video ? "camera and microphone" : "microphone";
  const Media = video ? "Camera and microphone" : "Microphone";
  const android = /android/i.test(navigator.userAgent);
  const ios = isIOS();
  const steps = ios ? IOS_STEPS : android ? ANDROID_STEPS : (DESKTOP_STEPS[browserName()] || DESKTOP_STEPS.chrome);

  switch (reason) {
    case "denied":
      return {
        eyebrow: "Permission needed",
        title: `${Media} access is blocked`,
        text: `Your browser is blocking this site's ${media}, so the other person would hear nothing. It takes about fifteen seconds to fix:`,
        steps,
        retry: "I've allowed it — try again",
        tone: "warn",
      };
    case "missing":
      return {
        eyebrow: "No device found",
        title: video ? "No camera or microphone" : "No microphone found",
        text: `This device doesn't seem to have a ${media} connected. Plug one in, or pair a headset, then try again.${video ? " You can also place a voice call instead." : ""}`,
        steps: [],
        retry: "Check again",
        tone: "warn",
      };
    case "busy":
      return {
        eyebrow: "Device in use",
        title: `Your ${media} is busy`,
        text: `Another app or tab is already using it. Close the other call or recording — Zoom, Meet, Teams, a voice recorder, another SpringsCircle tab — then try again.`,
        steps: [],
        retry: "Try again",
        tone: "warn",
      };
    case "insecure":
      return {
        eyebrow: "Insecure connection",
        title: "Calls need a secure connection",
        text: "Browsers only hand over a microphone over HTTPS. Open this site at its https:// address and the call will work.",
        steps: [],
        retry: null,
        tone: "danger",
      };
    case "unsupported":
      return {
        eyebrow: "Not supported here",
        title: "This browser can't place calls",
        text: ios
          ? "On iPhone and iPad, calls work in Safari. Open SpringsCircle in Safari — or add it to your Home Screen — and try again."
          : "Calls need a current version of Chrome, Edge, Firefox or Safari. Update your browser, or open SpringsCircle in one of those.",
        steps: [],
        retry: null,
        tone: "danger",
      };
    default:
      return {
        eyebrow: "Couldn't start",
        title: `We couldn't reach your ${media}`,
        text: "Something stopped the call from starting. Reload the page and try once more — if it keeps happening, restart your browser.",
        steps: [],
        retry: "Try again",
        tone: "warn",
      };
  }
}

/**
 * Pre-flight before dialling: catch a hard block before we ring someone.
 * Returns null when it's fine to proceed, otherwise a guidance reason.
 */
export async function preflightCall({ video = false } = {}) {
  if (!hasMediaSupport()) return "unsupported";
  if (!isSecureForMedia()) return "insecure";

  const mic = await queryMediaPermission("microphone");
  if (mic === "denied") return "denied";
  if (video && (await queryMediaPermission("camera")) === "denied") return "denied";

  // Only worth checking devices once permission is settled: before that the
  // list is anonymised and a mic may not be listed at all.
  if (mic === "granted" && !(await hasDevice("audioinput"))) return "missing";
  return null;
}
