// utils/accountSwitch.js — when a DIFFERENT account signs in on this browser,
// wipe everything the previous account left behind.
//
// The app caches a lot per person in localStorage / sessionStorage (feed,
// chat history, pending messages, unread counts, connections, drafts, the
// live-session claim, support chat…) without keying it by account. If the
// next person inherits that, they see someone else's data — or, as reported,
// get told "your live video is running" about another user's broadcast.
//
// Device-level preferences (theme, text size, sounds, prompt cooldowns) are
// kept: they belong to the device, not the person.

const LAST_ACCOUNT_KEY = "sc:last-account";

/** Keys (or prefixes ending in *) that survive an account switch. */
const KEEP = [
  LAST_ACCOUNT_KEY,
  "chat_theme_pref",
  "sc_font_size",
  "sc_sounds",
  "install_prompt_shown_at",
  "notif_modal_dismissed_*",
  "SpringsCircleSeenIntro_v2",
  "sc:tab-id",
];

const kept = (key) =>
  KEEP.some((k) => (k.endsWith("*") ? key.startsWith(k.slice(0, -1)) : key === k));

function wipe(storage) {
  try {
    const keys = [];
    for (let i = 0; i < storage.length; i++) keys.push(storage.key(i));
    keys.forEach((k) => { if (k && !kept(k)) storage.removeItem(k); });
  } catch {
    /* storage blocked */
  }
}

export function lastAccountId() {
  try {
    return localStorage.getItem(LAST_ACCOUNT_KEY)
      || JSON.parse(localStorage.getItem("springsCircleUser") || "null")?._id
      || null;
  } catch {
    return null;
  }
}

/**
 * Call right before storing a newly signed-in user.
 * @returns {boolean} true if a different account's data was cleared
 *          (the caller should then reload so in-memory state resets too).
 */
export async function prepareForAccount(newUserId) {
  const previous = lastAccountId();
  const switched = Boolean(previous && newUserId && String(previous) !== String(newUserId));

  if (switched) {
    // Detach the previous account from this device's push subscription, while
    // its token is still here, so their alerts don't reach the new person.
    try {
      const oldToken = localStorage.getItem("token");
      const reg = await navigator.serviceWorker?.getRegistration?.();
      const sub = await reg?.pushManager?.getSubscription?.();
      if (oldToken && sub) {
        const base = (import.meta.env.VITE_SERVER || "").replace(/\/$/, "");
        await fetch(`${base}/api/notifications/push-unsubscribe`, {
          method: "DELETE",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${oldToken}` },
          body: JSON.stringify({ endpoint: sub.endpoint }),
        }).catch(() => {});
      }
    } catch {
      /* best effort */
    }

    wipe(localStorage);
    wipe(sessionStorage);

    // Cached API responses from the service worker belong to the old account.
    try {
      const names = await caches.keys();
      await Promise.all(names.filter((n) => /api|pages|runtime/i.test(n)).map((n) => caches.delete(n)));
    } catch {
      /* Cache Storage unavailable */
    }
  }

  try {
    if (newUserId) localStorage.setItem(LAST_ACCOUNT_KEY, String(newUserId));
  } catch {
    /* ignore */
  }
  return switched;
}
