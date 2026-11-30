// utils/liveSessionLock.js — one live session per person, across every tab.
//
// Group calls, live video and 1:1 calls all hold a camera, a microphone and a
// socket room. Two tabs doing that at once is a real fault, not an edge case:
// you get two sets of audio, echo between your own streams, the server sees
// two members with one identity, and whichever tab you aren't looking at keeps
// broadcasting you. A duplicated or reloaded tab shares the same localStorage,
// so nothing stopped it.
//
// So a live session is a claim. Exactly one tab holds it. A second tab that
// wants one is told who has it and offered a switch — the holder leaves
// cleanly first, then the new tab takes over.
//
// The claim lives in localStorage (visible to every tab, survives a reload)
// and is kept warm by a heartbeat, so a tab that crashes or is force-closed
// doesn't lock the person out: its claim simply goes stale.

const KEY = "sc:live-session";
const MSG_KEY = "sc:live-session-msg"; // fallback channel for older browsers
const CHANNEL = "sc:live-session";
const TAB_KEY = "sc:tab-id";

const BEAT_MS = 2500;
/** Three missed beats and we treat the holder as gone. */
const STALE_MS = 8000;
/** How long to wait for a holder to acknowledge a handoff before forcing it. */
const HANDOFF_TIMEOUT_MS = 5000;

/** Stable for the life of this tab, and across reloads of it. */
export const TAB_ID = (() => {
  if (typeof window === "undefined") return "ssr";
  try {
    let id = sessionStorage.getItem(TAB_KEY);
    if (!id) {
      id = `tab_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
      sessionStorage.setItem(TAB_KEY, id);
    }
    return id;
  } catch {
    // Storage blocked: a per-load id still works, it just won't survive a
    // reload of this tab.
    return `tab_${Math.random().toString(36).slice(2, 10)}`;
  }
})();

/* ── Plain-English names, for the copy in the dialog ─────────────────── */

export const SESSION_LABELS = {
  meeting: "group call",
  host: "live video",
  watch: "live video",
  call: "call",
};

/** Can a session of this kind be picked up by another tab? */
export const CAN_RESUME = { meeting: true, watch: true, host: false, call: false };

/* ── Reading and writing the claim ───────────────────────────────────── */

const now = () => Date.now();

function rawSession() {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "null");
  } catch {
    return null;
  }
}

const isStale = (s) => !s?.at || now() - s.at > STALE_MS;

/** The account signed in in this browser right now. */
function currentUserId() {
  try {
    return JSON.parse(localStorage.getItem("springsCircleUser") || "null")?._id || null;
  } catch {
    return null;
  }
}

/**
 * A claim only counts for the account that made it. Two different people
 * signing in on the same browser share localStorage — without this, the
 * second person was told "your live video is running in another tab" about
 * the first person's broadcast.
 */
const belongsToMe = (s) => !s?.userId || !currentUserId() || String(s.userId) === String(currentUserId());

/**
 * The live session currently claimed by any tab, or null.
 * A claim whose heartbeat has stopped is treated as gone.
 * @returns {{tabId:string, kind:string, id:string, label?:string, video?:boolean, at:number}|null}
 */
export function readSession() {
  const s = rawSession();
  if (!s || !s.kind) return null;
  if (!belongsToMe(s)) return null; // someone else's session on this browser
  // Our own claim is live by definition — we're the one beating it.
  if (s.tabId === TAB_ID) return s;
  return isStale(s) ? null : s;
}

/** The session this tab holds, if any. */
export function heldHere() {
  const s = readSession();
  return s && s.tabId === TAB_ID ? s : null;
}

/** A session held by a *different* tab, if any. This is the conflict. */
export function heldElsewhere() {
  const s = readSession();
  return s && s.tabId !== TAB_ID ? s : null;
}

/* ── Messaging between tabs ──────────────────────────────────────────── */

let channel = null;
function bus() {
  if (channel !== null) return channel;
  try {
    channel = typeof BroadcastChannel === "function" ? new BroadcastChannel(CHANNEL) : false;
  } catch {
    channel = false;
  }
  return channel;
}

function post(message) {
  const payload = { ...message, from: TAB_ID, at: now() };
  const ch = bus();
  if (ch) {
    try {
      ch.postMessage(payload);
      return;
    } catch {
      /* fall through to storage */
    }
  }
  // Older Safari: a write to localStorage fires a `storage` event in every
  // *other* tab, which is all we need.
  try {
    localStorage.setItem(MSG_KEY, JSON.stringify({ ...payload, nonce: Math.random() }));
  } catch {
    /* nothing more we can do */
  }
}

function subscribe(handler) {
  const ch = bus();
  const onMessage = (e) => {
    const data = e?.data;
    if (data?.from && data.from !== TAB_ID) handler(data);
  };
  const onStorage = (e) => {
    if (e.key === MSG_KEY && e.newValue) {
      try {
        onMessage({ data: JSON.parse(e.newValue) });
      } catch {
        /* ignore */
      }
    }
    // Another tab claiming or releasing writes the record itself.
    if (e.key === KEY) handler({ type: "changed", from: "storage" });
  };

  if (ch) ch.addEventListener("message", onMessage);
  window.addEventListener("storage", onStorage);
  return () => {
    if (ch) ch.removeEventListener("message", onMessage);
    window.removeEventListener("storage", onStorage);
  };
}

/* ── Local listeners ─────────────────────────────────────────────────── */

const watchers = new Set();
const notify = () => {
  const snapshot = readSession();
  watchers.forEach((fn) => {
    try {
      fn(snapshot);
    } catch {
      /* one bad listener shouldn't stop the others */
    }
  });
};

/** Called whenever the claim changes, in this tab or another. */
export function onSessionChange(handler) {
  watchers.add(handler);
  return () => watchers.delete(handler);
}

/* ── Holding a claim ─────────────────────────────────────────────────── */

let beat = null;
let enderRef = null; // how to end the session this tab holds

function stopBeat() {
  if (beat) clearInterval(beat);
  beat = null;
}

function startBeat() {
  if (beat) return;
  beat = setInterval(() => {
    const s = rawSession();
    // Only keep beating while the claim is still ours; if another tab forced
    // a steal, stop rather than fighting over the record.
    if (s?.tabId !== TAB_ID) {
      stopBeat();
      return;
    }
    try {
      localStorage.setItem(KEY, JSON.stringify({ ...s, at: now() }));
    } catch {
      /* ignore */
    }
  }, BEAT_MS);
}

/**
 * Claim the live session for this tab.
 *
 * @param {{kind:"meeting"|"host"|"watch"|"call", id:string, label?:string, video?:boolean}} session
 * @param {() => void} ender  how to end it here when another tab asks for it
 */
export function holdSession(session, ender) {
  enderRef = ender || null;
  const record = { ...session, tabId: TAB_ID, userId: currentUserId(), at: now() };
  try {
    localStorage.setItem(KEY, JSON.stringify(record));
  } catch {
    /* ignore */
  }
  startBeat();
  post({ type: "claimed", session: record });
  notify();
  return record;
}

/**
 * Give up this tab's claim. Safe to call when we don't hold one.
 *
 * Pass the kind you think you're releasing and it will only let go of a
 * matching claim. Teardown paths are shared — a 1:1 call that ends runs the
 * same `finish()` whether or not a group call is also open in this tab — and
 * an unscoped release there would drop the meeting's claim and let another
 * tab start a second session.
 *
 * @param {{kind?: string, id?: string}} [expect]
 */
export function releaseSession(expect) {
  const s = rawSession();
  if (s && s.tabId !== TAB_ID) return; // not ours to release
  if (s && expect?.kind && s.kind !== expect.kind) return; // someone else's turn
  if (s && expect?.id && s.id !== expect.id) return;

  stopBeat();
  enderRef = null;
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
  post({ type: "released" });
  notify();
}

/* ── Switching tabs ──────────────────────────────────────────────────── */

const pendingHandoffs = new Map(); // requestId -> resolve

/**
 * Ask the holding tab to end its session so this tab can take over.
 *
 * Resolves true once the holder confirms, or once we've forced it: a tab a
 * browser has frozen in the background may never answer, and locking someone
 * out of their own call is worse than a forced claim — a frozen tab has
 * stopped beating and the server drops its socket anyway.
 *
 * @returns {Promise<boolean>} true if the holder acknowledged, false if forced
 */
export function requestHandoff() {
  const holder = heldElsewhere();
  if (!holder) return Promise.resolve(true); // nothing to take

  const requestId = `ho_${now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  return new Promise((resolve) => {
    let settled = false;
    let timer = null;
    const done = (acknowledged) => {
      if (settled) return;
      settled = true;
      pendingHandoffs.delete(requestId);
      clearTimeout(timer);
      resolve(acknowledged);
    };

    pendingHandoffs.set(requestId, () => done(true));
    post({ type: "handoff", to: holder.tabId, requestId });

    timer = setTimeout(() => {
      // Force it: drop the unresponsive claim ourselves.
      const s = rawSession();
      if (s && s.tabId === holder.tabId) {
        try {
          localStorage.removeItem(KEY);
        } catch {
          /* ignore */
        }
      }
      notify();
      done(false);
    }, HANDOFF_TIMEOUT_MS);
  });
}

/* ── Telling the person about a clash ────────────────────────────────── */

const CONFLICT_EVENT = "sc:live-session-conflict";

/**
 * Something was refused because another tab holds the session. The contexts
 * raise this instead of a toast, because "you're already in a call elsewhere"
 * needs two buttons — switch, or don't — not a message that vanishes.
 *
 * @param {{holder: object, attempt: {kind:string, id?:string, label?:string, video?:boolean}}} detail
 */
export function raiseConflict(detail) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(CONFLICT_EVENT, { detail }));
}

export function onConflict(handler) {
  const fn = (e) => handler(e.detail);
  window.addEventListener(CONFLICT_EVENT, fn);
  return () => window.removeEventListener(CONFLICT_EVENT, fn);
}

/* ── Wiring ──────────────────────────────────────────────────────────── */

let unsubscribe = null;

/** Starts listening for other tabs. Runs once, on import. */
function listen() {
  if (unsubscribe || typeof window === "undefined") return;

  unsubscribe = subscribe((msg) => {
    switch (msg.type) {
      case "handoff": {
        // Another tab wants the session. Only the holder acts.
        if (msg.to !== TAB_ID || !heldHere()) return;
        const end = enderRef;
        enderRef = null;
        try {
          end?.(); // leaves the room, stops the camera, clears the UI
        } catch (err) {
          console.warn("⚠️ Handing over the live session:", err?.message || err);
        }
        releaseSession();
        post({ type: "handoff-done", requestId: msg.requestId });
        break;
      }
      case "handoff-done": {
        pendingHandoffs.get(msg.requestId)?.();
        break;
      }
      case "claimed":
      case "released":
      case "changed":
        notify();
        break;
      default:
        break;
    }
  });

  // A tab closing mid-call must not leave its claim behind for 8 seconds.
  window.addEventListener("pagehide", () => {
    if (heldHere()) releaseSession();
  });
}

if (typeof window !== "undefined") listen();
