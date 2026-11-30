import React, { useState, useEffect, useCallback } from "react";
import { setSoundsEnabled } from "../../utils/sounds";
import { BellRing, Send, Smartphone } from "lucide-react";
import axiosBase from "../../utils/axiosBase";
import { usePushNotifications } from "../../hooks/usePushNotifications";
import { browserName, isIOSNotInstalled } from "../../utils/push";
import { Section, Row, Toggle, Field, Notice, useAutoSave, useSettingsData } from "./shared";

const CATEGORIES = [
  { key: "messages", label: "Messages", desc: "New chat messages" },
  { key: "calls", label: "Calls", desc: "Incoming and missed calls ring on this device" },
  { key: "comments", label: "Comments & mentions", desc: "Replies to your posts" },
  { key: "follows", label: "Followers & connections", desc: "New followers and connection requests" },
  { key: "profile", label: "Profile views", desc: "When someone new visits your profile" },
];

const tz = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const announce = () => window.dispatchEvent(new Event("notificationSettingsChanged"));

function DeviceCard({ accountPushOn }) {
  const { isSupported, permission, isSubscribed, endpoint, requestPermissionAndSubscribe, unsubscribe } = usePushNotifications();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [registered, setRegistered] = useState(null);

  useEffect(() => {
    if (!endpoint) { setRegistered(false); return; }
    axiosBase.get("/api/notifications/status", { params: { endpoint } })
      .then((r) => setRegistered(!!r.data.thisDeviceRegistered))
      .catch(() => setRegistered(null));
  }, [endpoint]);

  let state = { tone: "ok", label: "Receiving alerts", text: "Messages and calls will reach this device even when SpringsCircle is closed." };
  if (!isSupported) state = isIOSNotInstalled()
    ? { tone: "warn", label: "Install required", text: "On iPhone, add SpringsCircle to your Home Screen (Share → Add to Home Screen) to get alerts." }
    : { tone: "dim", label: "Not supported", text: "This browser can’t receive push alerts. Try Chrome, Edge, Firefox or Safari 16.4+." };
  else if (permission === "denied") state = { tone: "bad", label: "Blocked by browser", text: `Notifications are blocked for this site in ${browserName()[0].toUpperCase() + browserName().slice(1)}. Open the site permissions (icon left of the address bar) and allow Notifications.` };
  else if (permission !== "granted" || !isSubscribed) state = { tone: "warn", label: "Off on this device", text: "Turn on alerts to get messages and calls when the app is closed." };
  else if (!accountPushOn) state = { tone: "warn", label: "Paused in your account", text: "This device is ready, but push alerts are switched off below." };
  else if (registered === false) state = { tone: "warn", label: "Reconnecting", text: "This device lost its registration — turning alerts on again fixes it." };

  const run = async (fn) => { setBusy(true); setMsg(null); try { await fn(); } finally { setBusy(false); announce(); } };

  const enable = () => run(async () => {
    const r = await requestPermissionAndSubscribe();
    if (!r.success) setMsg({ tone: "error", text: r.reason === "blocked" ? "Your browser blocked the request." : "Couldn’t turn on alerts on this device." });
    else setRegistered(true);
  });
  const disable = () => run(async () => { await unsubscribe(); setRegistered(false); });
  const test = () => run(async () => {
    const { data } = await axiosBase.post("/api/notifications/test");
    setMsg(data.success
      ? { tone: "ok", text: `Test sent to ${data.delivered} device${data.delivered === 1 ? "" : "s"}. If this tab is focused, switch away to see it.` }
      : { tone: "error", text: "No registered devices received it." });
  });

  const ready = isSupported && permission === "granted" && isSubscribed;
  return (
    <div className="sc-card st-device">
      <div className="st-device-head">
        <span className="st-device-icon"><Smartphone size={18} /></span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="sc-row-label">This device</div>
          <span className={`sc-badge sc-badge-${state.tone}`}><span className="sc-dot" /> {state.label}</span>
        </div>
      </div>
      <p className="sc-row-desc" style={{ margin: "12px 0 14px" }}>{state.text}</p>
      <div className="st-actions">
        {isSupported && permission !== "denied" && (!ready || registered === false) && (
          <button className="sc-btn sc-btn-ember sc-btn-sm" onClick={enable} disabled={busy}><BellRing size={14} /> Turn on alerts</button>
        )}
        {ready && accountPushOn && <button className="sc-btn sc-btn-ghost sc-btn-sm" onClick={test} disabled={busy}><Send size={14} /> Send a test</button>}
        {ready && <button className="sc-btn sc-btn-ghost sc-btn-sm" onClick={disable} disabled={busy}>Turn off on this device</button>}
      </div>
      {msg && <div style={{ marginTop: 12 }}><Notice tone={msg.tone}>{msg.text}</Notice></div>}
    </div>
  );
}

export default function NotificationSettings() {
  const { data, merge } = useSettingsData();
  const ns = data?.settings?.notificationSettings || {};
  const [prefs, setPrefs] = useState(() => ({
    push: ns.push !== false,
    email: ns.email !== false,
    sound: ns.sound !== false,
    messages: ns.messages !== false,
    calls: ns.calls !== false,
    comments: ns.comments !== false,
    follows: ns.follows !== false,
    profile: ns.profile !== false,
  }));

  // Keep the device copy of "In-app sounds" in step with the account.
  useEffect(() => { setSoundsEnabled(ns.sound !== false); }, [ns.sound]);

  const save = useCallback(async (body) => {
    await axiosBase.put("/api/settings/notifications", { ...body, timezone: tz() });
    if (body.sound !== undefined) setSoundsEnabled(body.sound);
    merge("notificationSettings", body);
    announce();
  }, [merge]);
  const { status, queue } = useAutoSave(save);

  const set = (key, value) => {
    const prev = prefs[key];
    setPrefs((p) => ({ ...p, [key]: value }));
    queue({ [key]: value }, () => setPrefs((p) => ({ ...p, [key]: prev })));
  };

  // ── Quiet hours ──
  const [dnd, setDnd] = useState({ enabled: !!ns.dndEnabled, from: ns.dndFrom || "22:00", until: ns.dndUntil || "07:00" });
  const [dndActive, setDndActive] = useState(false);
  const [dndStatus, setDndStatus] = useState("idle");

  useEffect(() => {
    axiosBase.get("/api/notifications/settings/dnd").then((r) => setDndActive(!!r.data.dndActive)).catch(() => {});
  }, []);

  const saveDnd = async (next) => {
    const prev = dnd;
    setDnd(next);
    if (next.enabled && next.from === next.until) { setDndStatus("error"); return; }
    setDndStatus("saving");
    try {
      const { data: r } = await axiosBase.put("/api/notifications/settings/dnd", {
        dndEnabled: next.enabled, dndFrom: next.from, dndUntil: next.until, timezone: tz(),
      });
      setDndActive(!!r.dndActive);
      merge("notificationSettings", { dndEnabled: next.enabled, dndFrom: next.from, dndUntil: next.until });
      setDndStatus("saved");
      setTimeout(() => setDndStatus("idle"), 1800);
      announce();
    } catch {
      setDnd(prev);
      setDndStatus("error");
    }
  };

  const muted = !prefs.push;
  return (
    <>
      <Section eyebrow="Alerts" title="How we reach you" desc="Choose what can interrupt you, and where." status={status}>
        <DeviceCard accountPushOn={prefs.push} />

        <div className="sc-card">
          <Row label="Push alerts" desc="Master switch for every device you’ve signed in on">
            <Toggle label="Push alerts" checked={prefs.push} onChange={(v) => set("push", v)} />
          </Row>
          <Row label="Email" desc="Only when you’re offline, at most once every 30 minutes per person">
            <Toggle label="Email" checked={prefs.email} onChange={(v) => set("email", v)} />
          </Row>
          <Row label="In-app sounds" desc="Message and notification sounds while the app is open">
            <Toggle label="In-app sounds" checked={prefs.sound} onChange={(v) => set("sound", v)} />
          </Row>
        </div>
      </Section>

      <Section eyebrow="Categories" title="What to alert me about" desc={muted ? "Push alerts are off — these apply to email and the in-app bell." : "Everything still shows in your notification list."}>
        <div className="sc-card">
          {CATEGORIES.map((c) => (
            <Row key={c.key} label={c.label} desc={c.desc}>
              <Toggle label={c.label} checked={prefs[c.key]} onChange={(v) => set(c.key, v)} />
            </Row>
          ))}
        </div>
      </Section>

      <Section
        eyebrow="Quiet hours"
        title="Do Not Disturb"
        desc="Alerts are saved silently during these hours and calls won’t ring your lock screen."
        status={dndStatus}
        action={dnd.enabled && dndActive ? <span className="sc-badge sc-badge-warn"><span className="sc-dot" /> On now</span> : null}
      >
        <div className="sc-card">
          <Row label="Schedule quiet hours" desc={`Uses your local time (${tz()})`}>
            <Toggle label="Schedule quiet hours" checked={dnd.enabled} onChange={(v) => saveDnd({ ...dnd, enabled: v })} />
          </Row>
          {dnd.enabled && (
            <div className="st-grid-2" style={{ paddingTop: 14 }}>
              <Field label="From" id="dnd-from">
                <input id="dnd-from" type="time" className="sc-input" value={dnd.from}
                  onChange={(e) => setDnd({ ...dnd, from: e.target.value })}
                  onBlur={() => saveDnd(dnd)} />
              </Field>
              <Field label="Until" id="dnd-until">
                <input id="dnd-until" type="time" className="sc-input" value={dnd.until}
                  onChange={(e) => setDnd({ ...dnd, until: e.target.value })}
                  onBlur={() => saveDnd(dnd)} />
              </Field>
            </div>
          )}
          {dndStatus === "error" && dnd.from === dnd.until && <Notice tone="error">Start and end times must be different.</Notice>}
        </div>
      </Section>
    </>
  );
}
