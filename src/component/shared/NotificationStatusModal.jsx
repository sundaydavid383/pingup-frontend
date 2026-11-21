import React, { useState } from "react";
import { BellRing, BellOff, Moon, Smartphone, Wrench, X, MessageCircle, PhoneCall, Heart } from "lucide-react";
import axiosBase from "../../utils/axiosBase";
import { enablePush, syncSubscription, browserName } from "../../utils/push";

const UNBLOCK_STEPS = {
  chrome: ["Click the icon left of the address bar (🔒 or ⚙)", "Open “Site settings” → Notifications", "Choose “Allow”, then come back to this tab"],
  edge: ["Click the 🔒 icon in the address bar", "Open “Permissions for this site”", "Set Notifications to “Allow”, then come back"],
  firefox: ["Click the 🔒 icon in the address bar", "Next to “Send notifications”, clear the Blocked setting", "Reload this tab"],
  safari: ["Safari → Settings → Websites → Notifications", "Find this site and choose “Allow”", "Come back to this tab"],
  opera: ["Click the 🔒 icon in the address bar", "Set Notifications to “Allow”", "Reload this tab"],
};

const fmt = (t) => {
  if (!t) return "";
  const [h, m] = t.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`;
};

const COPY = {
  off: {
    icon: BellRing,
    eyebrow: "Stay reachable",
    title: "Turn on alerts",
    text: "Get messages and incoming calls on this device — even when SpringsCircle isn’t open.",
  },
  blocked: {
    icon: BellOff,
    eyebrow: "Alerts are blocked",
    title: "Your browser is blocking us",
    text: "Calls and messages can’t reach you while the tab is closed. Unblock notifications for this site:",
  },
  ios_install: {
    icon: Smartphone,
    eyebrow: "One quick step",
    title: "Add SpringsCircle to your Home Screen",
    text: "On iPhone, alerts only work for apps on the Home Screen. Tap Share ⬆︎ then “Add to Home Screen”, and open it from there.",
  },
  account_off: {
    icon: BellOff,
    eyebrow: "Alerts are paused",
    title: "Push alerts are off in Settings",
    text: "Your browser allows alerts, but your account has them switched off — so calls and messages stay silent.",
  },
  repair: {
    icon: Wrench,
    eyebrow: "Needs a refresh",
    title: "This device isn’t receiving alerts",
    text: "Alerts are allowed, but this device lost its connection to our alert service. Reconnect it in one tap.",
  },
  dnd_active: {
    icon: Moon,
    eyebrow: "Do Not Disturb",
    title: "You’re in quiet hours",
    text: "Alerts are saved silently and will be waiting for you. Calls won’t ring on your lock screen.",
  },
};

const NotificationStatusModal = ({ modalState, dndInfo, onDismiss, onGoToSettings, onResolved }) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (!modalState || !COPY[modalState]) return null;
  const c = COPY[modalState];
  const Icon = c.icon;

  const run = async (fn) => {
    setBusy(true);
    setError("");
    try {
      const msg = await fn();
      if (msg) setError(msg);
      else {
        window.dispatchEvent(new Event("notificationSettingsChanged"));
        onResolved?.();
        onDismiss();
      }
    } finally {
      setBusy(false);
    }
  };

  const enable = () =>
    run(async () => {
      const r = await enablePush();
      if (r.ok) return null;
      if (r.reason === "blocked") return "Your browser blocked the request — follow the steps in Settings → Alerts.";
      if (r.reason === "dismissed") return "No problem — you can turn alerts on any time from Settings.";
      return "Couldn’t register this device. Check your connection and try again.";
    });

  const turnAccountOn = () =>
    run(async () => {
      await axiosBase.put("/api/settings/notifications", { push: true });
      await syncSubscription();
      return null;
    });

  const reconnect = () => run(async () => ((await syncSubscription()) ? null : "Still couldn’t connect. Try reloading the page."));

  return (
    <>
      <div className="sc-overlay" onClick={onDismiss} />
      <div className="sc-modal" role="dialog" aria-modal="true" aria-labelledby="nsm-title">
        <div className="sc-modal-head">
          <button className="sc-icon-btn sc-modal-close" onClick={onDismiss} aria-label="Close">
            <X size={16} />
          </button>
          <div className="sc-halo"><Icon size={24} /></div>
          <div className="sc-eyebrow">{c.eyebrow}</div>
          <h2 id="nsm-title" className="sc-display" style={{ fontSize: 22, margin: "6px 0 6px" }}>{c.title}</h2>
          <p className="sc-muted" style={{ fontSize: 14, lineHeight: 1.55, margin: 0 }}>{c.text}</p>
        </div>

        <div className="sc-modal-body">
          {modalState === "off" && (
            <div style={{ display: "grid", gap: 10, margin: "4px 0 20px" }}>
              {[
                [MessageCircle, "Messages", "See who wrote, straight from your lock screen"],
                [PhoneCall, "Calls", "Answer or decline without opening the app"],
                [Heart, "Activity", "Comments, follows and announcements"],
              ].map(([I, t, d]) => (
                <div key={t} style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
                  <span className="sc-icon-btn" style={{ cursor: "default", color: "var(--sc-ember)" }}><I size={16} /></span>
                  <div>
                    <div className="sc-row-label">{t}</div>
                    <div className="sc-row-desc">{d}</div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {modalState === "blocked" && (
            <ol className="sc-steps" style={{ margin: "0 0 18px" }}>
              {(UNBLOCK_STEPS[browserName()] || UNBLOCK_STEPS.chrome).map((s) => <li key={s}>{s}</li>)}
            </ol>
          )}

          {modalState === "dnd_active" && (
            <div className="sc-card" style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 18 }}>
              <Moon size={18} color="var(--sc-ember)" />
              <div>
                <div className="sc-row-label">{dndInfo?.dndFrom && dndInfo?.dndUntil ? `${fmt(dndInfo.dndFrom)} – ${fmt(dndInfo.dndUntil)}` : "Quiet hours on"}</div>
                <div className="sc-row-desc">Your local time</div>
              </div>
            </div>
          )}

          {error && (
            <p role="alert" style={{ fontSize: 13, color: "var(--sc-danger)", background: "var(--sc-danger-soft)", borderRadius: 12, padding: "10px 12px", margin: "0 0 14px" }}>
              {error}
            </p>
          )}

          <div style={{ display: "grid", gap: 10 }}>
            {modalState === "off" && <button className="sc-btn sc-btn-ember sc-btn-block" disabled={busy} onClick={enable}>{busy ? "Waiting for your browser…" : "Turn on alerts"}</button>}
            {modalState === "account_off" && <button className="sc-btn sc-btn-ember sc-btn-block" disabled={busy} onClick={turnAccountOn}>{busy ? "Turning on…" : "Turn alerts back on"}</button>}
            {modalState === "repair" && <button className="sc-btn sc-btn-ember sc-btn-block" disabled={busy} onClick={reconnect}>{busy ? "Reconnecting…" : "Reconnect this device"}</button>}
            {(modalState === "dnd_active" || modalState === "blocked") && (
              <button className="sc-btn sc-btn-ember sc-btn-block" onClick={() => { onDismiss(); onGoToSettings?.(); }}>
                {modalState === "dnd_active" ? "Adjust quiet hours" : "Open alert settings"}
              </button>
            )}
            <button className="sc-btn sc-btn-ghost sc-btn-block" onClick={onDismiss}>
              {modalState === "dnd_active" ? "Keep quiet hours" : "Not now"}
            </button>
          </div>
        </div>
      </div>
    </>
  );
};

export default NotificationStatusModal;
