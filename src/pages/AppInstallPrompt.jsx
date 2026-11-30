import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { Download, Share, X } from "lucide-react";
import "../styles/appinstallprompt.css";
import { APP_NAME } from "../constants/appConfig";

/**
 * Install suggestion as a small card that slides up from the bottom corner.
 * No backdrop and no focus trap — the page stays fully usable behind it.
 */
// Shown at most once every 7 days — counted from when it was SHOWN, so
// ignoring it (or just reloading) doesn't bring it back on every visit.
const SHOWN_KEY = "install_prompt_shown_at";
const COOLDOWN_DAYS = 7;
const SHOW_DELAY_MS = 15000; // let people settle in before suggesting anything
const HIDDEN_ON = /^\/(admin|chatbox|auth)/; // focused or typing-heavy screens

const isStandalone = () =>
  window.matchMedia?.("(display-mode: standalone)").matches || window.navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.MSStream;

const shownRecently = () => {
  try {
    const at = Number(localStorage.getItem(SHOWN_KEY) || 0);
    return Date.now() - at < COOLDOWN_DAYS * 86400000;
  } catch {
    return false;
  }
};
const markShown = () => {
  try { localStorage.setItem(SHOWN_KEY, String(Date.now())); } catch { /* ignore */ }
};

export default function AppInstallPrompt() {
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [mode, setMode] = useState(null); // null | "install" | "ios"
  const [visible, setVisible] = useState(false);
  const { pathname } = useLocation();

  useEffect(() => {
    if (isStandalone() || shownRecently()) return;
    let timer;

    const onPrompt = (e) => {
      e.preventDefault(); // keep Chrome's own banner away; we show our card instead
      setDeferredPrompt(e);
      clearTimeout(timer);
      timer = setTimeout(() => setMode("install"), SHOW_DELAY_MS);
    };
    const onInstalled = () => {
      setMode(null);
      setDeferredPrompt(null);
    };

    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);

    // iOS Safari never fires beforeinstallprompt — offer the manual steps instead.
    if (isIOS()) timer = setTimeout(() => setMode("ios"), SHOW_DELAY_MS);

    return () => {
      clearTimeout(timer);
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const hiddenHere = HIDDEN_ON.test(pathname);

  // Animate in after mount so the slide-up transition runs. The 7-day quiet
  // period only starts once the card is actually on screen.
  useEffect(() => {
    if (!mode || hiddenHere) return;
    markShown();
    const t = requestAnimationFrame(() => setVisible(true));
    return () => cancelAnimationFrame(t);
  }, [mode, hiddenHere]);

  const close = () => {
    setVisible(false);
    setTimeout(() => setMode(null), 300);
  };

  const install = async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice.catch(() => null);
    setDeferredPrompt(null);
    if (choice?.outcome === "accepted") {
      try { localStorage.setItem(SHOWN_KEY, String(Date.now() + 3650 * 86400000)); } catch { /* ignore */ }
    }
    close();
  };

  if (!mode || hiddenHere) return null;

  return (
    <aside
      className={`install-card${visible ? " is-visible" : ""}`}
      role="complementary"
      aria-label={`Install ${APP_NAME}`}
    >
      <button className="install-close" onClick={() => close()} aria-label="Dismiss">
        <X size={16} />
      </button>
      <img src="/icons/icon-192.png" alt="" className="install-icon" />
      <div className="install-copy">
        <strong>Get the {APP_NAME} app</strong>
        {mode === "ios" ? (
          <span>
            Tap <Share size={13} className="install-inline-icon" aria-label="Share" /> then “Add to Home Screen” for
            alerts and calls.
          </span>
        ) : (
          <span>Faster, works offline, and rings for calls.</span>
        )}
      </div>
      {mode === "install" && (
        <button className="install-btn" onClick={install}>
          <Download size={15} /> Install
        </button>
      )}
    </aside>
  );
}
