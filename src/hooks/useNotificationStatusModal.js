import { useState, useEffect, useRef, useCallback } from "react";
import axiosBase from "../utils/axiosBase";
import {
  isPushSupported,
  getPermission,
  getSubscription,
  syncSubscription,
  isIOSNotInstalled,
} from "../utils/push";

/**
 * Decides whether to show the notification status modal, and in which state.
 * Every state is derived from live sources, so the modal always describes
 * what will actually happen when someone messages or calls this user:
 *
 *   "off"          browser permission not asked yet          → one-tap enable
 *   "blocked"      browser permission denied                 → how to unblock
 *   "ios_install"  iPhone Safari tab (push needs home screen) → install hint
 *   "account_off"  allowed in browser, but disabled in Settings → turn back on
 *   "repair"       allowed + on, but this device isn't registered and re-sync failed
 *   "dnd_active"   Do Not Disturb is silencing alerts right now
 *   null           everything works — no modal
 */
const FIRST_CHECK_DELAY_MS = 6000;
const COOLDOWN_HOURS = { off: 72, blocked: 168, ios_install: 168, account_off: 168, repair: 24, dnd_active: 12 };
const keyFor = (state) => `notif_modal_dismissed_${state}`;
// Only ever ONE notification modal per browser session — no follow-up modal
// after the user acts on it, and none popping up again later in the session.
const SESSION_KEY = "notif_modal_shown_this_session";
const shownThisSession = () => {
  try { return sessionStorage.getItem(SESSION_KEY) === "1"; } catch { return false; }
};
const markShown = () => {
  try { sessionStorage.setItem(SESSION_KEY, "1"); } catch { /* ignore */ }
};

function inCooldown(state) {
  try {
    const last = Number(localStorage.getItem(keyFor(state)) || 0);
    return Date.now() - last < (COOLDOWN_HOURS[state] || 72) * 3600_000;
  } catch {
    return false;
  }
}

export async function computeNotificationState() {
  if (!localStorage.getItem("token")) return { state: null };
  if (!isPushSupported()) return { state: isIOSNotInstalled() ? "ios_install" : null };

  const permission = getPermission();
  if (permission === "denied") return { state: "blocked" };
  if (permission === "default") return { state: "off" };

  // Permission granted — ask the server what it will actually do.
  let sub = await getSubscription();
  const { data } = await axiosBase.get("/api/notifications/status", {
    params: sub ? { endpoint: sub.endpoint } : {},
  });
  if (!data?.success) return { state: null };

  if (!data.pushEnabled) return { state: "account_off", status: data };

  if (!sub || data.thisDeviceRegistered === false) {
    const ok = await syncSubscription(); // self-heal silently
    if (!ok) return { state: "repair", status: data };
  }

  if (data.dndActive) return { state: "dnd_active", status: data };
  return { state: null, status: data };
}

/**
 * @param {{ suppress?: boolean }} opts  suppress = true on pages that already
 *   show alert status themselves (Settings, Admin) so two never stack.
 */
export function useNotificationStatusModal({ suppress = false } = {}) {
  const [modalState, setModalState] = useState(null);
  const suppressRef = useRef(suppress);
  suppressRef.current = suppress;
  const [dndInfo, setDndInfo] = useState({ dndFrom: "", dndUntil: "" });
  const evaluatingRef = useRef(false);
  const dismissedRef = useRef(new Set()); // dismissed this session

  const evaluate = useCallback(async ({ force = false } = {}) => {
    if (evaluatingRef.current) return;
    evaluatingRef.current = true;
    try {
      const { state, status } = await computeNotificationState();
      if (status) setDndInfo({ dndFrom: status.dndFrom, dndUntil: status.dndUntil });

      setModalState((current) => {
        // Always close the modal when the problem it describes is gone.
        if (!state) return null;
        if (current) return current === state ? current : null; // never swap to a second modal
        if (suppressRef.current || shownThisSession()) return null;
        if (!force && (dismissedRef.current.has(state) || inCooldown(state))) return null;
        markShown();
        return state;
      });
    } catch {
      /* network hiccup — keep whatever we're showing */
    } finally {
      evaluatingRef.current = false;
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => evaluate(), FIRST_CHECK_DELAY_MS);

    const onVisible = () => document.visibilityState === "visible" && evaluate();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("notificationSettingsChanged", onVisible);

    let permStatus;
    navigator.permissions
      ?.query({ name: "notifications" })
      .then((s) => {
        permStatus = s;
        s.onchange = () => evaluate();
      })
      .catch(() => {});

    // DND windows start/end on the clock — re-check every 5 minutes.
    const interval = setInterval(() => evaluate(), 5 * 60_000);

    return () => {
      clearTimeout(timer);
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("notificationSettingsChanged", onVisible);
      if (permStatus) permStatus.onchange = null;
    };
  }, [evaluate]);

  const dismiss = useCallback(() => {
    setModalState((state) => {
      if (state) {
        dismissedRef.current.add(state);
        try {
          localStorage.setItem(keyFor(state), String(Date.now()));
        } catch {
          /* ignore */
        }
      }
      return null;
    });
  }, []);

  return { modalState, dndInfo, dismiss, refetch: () => evaluate({ force: true }) };
}
