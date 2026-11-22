import React, { useState, useEffect, useCallback } from "react";
import { Eye, EyeOff, Monitor, Smartphone, Tablet, LogOut, ShieldAlert } from "lucide-react";
import toast from "react-hot-toast";
import axiosBase from "../../utils/axiosBase";
import { useAuth } from "../../context/AuthContext";
import { Section, Field, Notice, useSettingsData } from "./shared";

const PasswordInput = ({ id, value, onChange, autoComplete, placeholder }) => {
  const [show, setShow] = useState(false);
  return (
    <div className="sc-input-wrap">
      <input id={id} className="sc-input" type={show ? "text" : "password"} value={value}
        onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} placeholder={placeholder} />
      <button type="button" className="sc-input-icon" onClick={() => setShow(!show)} aria-label={show ? "Hide password" : "Show password"}>
        {show ? <EyeOff size={16} /> : <Eye size={16} />}
      </button>
    </div>
  );
};

const strength = (p) => {
  let s = 0;
  if (p.length >= 8) s++;
  if (p.length >= 12) s++;
  if (/[A-Z]/.test(p) && /[a-z]/.test(p)) s++;
  if (/\d/.test(p)) s++;
  if (/[^A-Za-z0-9]/.test(p)) s++;
  return Math.min(s, 4);
};
const STRENGTH = ["Too short", "Weak", "Okay", "Good", "Strong"];

function PasswordForm({ hasPassword, onDone }) {
  const [f, setF] = useState({ current: "", next: "", confirm: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const s = strength(f.next);

  const submit = async (e) => {
    e.preventDefault();
    setErr("");
    if (f.next.length < 8) return setErr("Use at least 8 characters.");
    if (f.next !== f.confirm) return setErr("The new passwords don’t match.");
    setBusy(true);
    try {
      const { data } = await axiosBase.put("/api/settings/change-password", {
        currentPassword: f.current, newPassword: f.next, confirmNewPassword: f.confirm,
      });
      toast.success(data.message || "Password updated");
      setF({ current: "", next: "", confirm: "" });
      onDone?.();
    } catch (e2) {
      setErr(e2.response?.data?.message || "Couldn’t update your password");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="sc-card" noValidate>
      {!hasPassword && <Notice>You signed up with Google. Set a password to also sign in with your email.</Notice>}
      {hasPassword && (
        <Field label="Current password" id="pw-current">
          <PasswordInput id="pw-current" value={f.current} onChange={(v) => setF({ ...f, current: v })} autoComplete="current-password" />
        </Field>
      )}
      <div className="st-grid-2">
        <Field label="New password" id="pw-new">
          <PasswordInput id="pw-new" value={f.next} onChange={(v) => setF({ ...f, next: v })} autoComplete="new-password" />
        </Field>
        <Field label="Confirm new password" id="pw-confirm">
          <PasswordInput id="pw-confirm" value={f.confirm} onChange={(v) => setF({ ...f, confirm: v })} autoComplete="new-password" />
        </Field>
      </div>
      {f.next && (
        <div className="st-meter" aria-label={`Password strength: ${STRENGTH[s]}`}>
          {[0, 1, 2, 3].map((i) => <span key={i} className={i < s ? `on s${s}` : ""} />)}
          <em>{STRENGTH[s]}</em>
        </div>
      )}
      {err && <Notice tone="error">{err}</Notice>}
      <div className="st-actions" style={{ marginTop: 6 }}>
        <button className="sc-btn sc-btn-ember" disabled={busy}>{busy ? "Saving…" : hasPassword ? "Update password" : "Set password"}</button>
        {hasPassword && <span className="sc-row-desc">Other devices will be signed out.</span>}
      </div>
    </form>
  );
}

function EmailForm({ email, hasPassword, onDone }) {
  const [f, setF] = useState({ newEmail: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const submit = async (e) => {
    e.preventDefault();
    setErr("");
    setBusy(true);
    try {
      const { data } = await axiosBase.put("/api/settings/change-email", f);
      toast.success(data.message || "Email updated");
      onDone?.(f.newEmail.trim().toLowerCase());
      setF({ newEmail: "", password: "" });
    } catch (e2) {
      setErr(e2.response?.data?.message || "Couldn’t change your email");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="sc-card">
      <p className="sc-row-desc" style={{ margin: "0 0 14px" }}>Current: <strong style={{ color: "var(--sc-text)" }}>{email}</strong></p>
      {!hasPassword ? (
        <Notice>Set a password above first — we use it to confirm email changes.</Notice>
      ) : (
        <>
          <div className="st-grid-2">
            <Field label="New email" id="em-new">
              <input id="em-new" className="sc-input" type="email" autoComplete="email" value={f.newEmail} onChange={(e) => setF({ ...f, newEmail: e.target.value })} required />
            </Field>
            <Field label="Password" id="em-pw">
              <PasswordInput id="em-pw" value={f.password} onChange={(v) => setF({ ...f, password: v })} autoComplete="current-password" />
            </Field>
          </div>
          {err && <Notice tone="error">{err}</Notice>}
          <button className="sc-btn sc-btn-ember" disabled={busy || !f.newEmail || !f.password}>{busy ? "Saving…" : "Change email"}</button>
        </>
      )}
    </form>
  );
}

const DeviceIcon = ({ type }) => (type === "Mobile" ? <Smartphone size={18} /> : type === "Tablet" ? <Tablet size={18} /> : <Monitor size={18} />);
const ago = (d) => {
  const s = Math.max(0, (Date.now() - new Date(d)) / 1000);
  if (s < 90) return "active now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(d).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
};

function Devices() {
  const [devices, setDevices] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(() => {
    axiosBase.get("/api/settings/devices").then((r) => setDevices(r.data.devices || [])).catch(() => setDevices([]));
  }, []);
  useEffect(load, [load]);

  const signOut = async (id) => {
    setBusyId(id);
    try {
      await axiosBase.post(`/api/settings/logout-session/${id}`);
      setDevices((d) => d.filter((x) => x.sessionId !== id));
      toast.success("Device signed out");
    } catch (e) {
      toast.error(e.response?.data?.message || "Couldn’t sign that device out");
    } finally {
      setBusyId(null);
    }
  };

  if (!devices) return <div className="sc-card"><div className="sc-skel" style={{ height: 48 }} /><div className="sc-skel" style={{ height: 48, marginTop: 12 }} /></div>;
  return (
    <div className="sc-card">
      {devices.length === 0 && <p className="sc-row-desc" style={{ margin: 0 }}>No other active sessions.</p>}
      {devices.map((d) => (
        <div key={d.sessionId} className="sc-row">
          <div style={{ display: "flex", gap: 12, alignItems: "center", minWidth: 0 }}>
            <span className="st-device-icon"><DeviceIcon type={d.deviceType} /></span>
            <div style={{ minWidth: 0 }}>
              <div className="sc-row-label">{d.deviceLabel} {d.isCurrent && <span className="sc-badge sc-badge-ok" style={{ marginLeft: 6 }}>This device</span>}</div>
              <div className="sc-row-desc">{d.ip ? `${d.ip} · ` : ""}{ago(d.lastActiveAt)}</div>
            </div>
          </div>
          {!d.isCurrent && (
            <button className="sc-btn sc-btn-ghost sc-btn-sm" disabled={busyId === d.sessionId} onClick={() => signOut(d.sessionId)}>
              <LogOut size={14} /> Sign out
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

function DangerZone({ hasPassword }) {
  const { logout } = useAuth();
  const [mode, setMode] = useState(null); // 'deactivate' | 'delete'
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const word = mode === "delete" ? "DELETE" : "DEACTIVATE";

  const confirm = async () => {
    setBusy(true);
    setErr("");
    const body = hasPassword ? { password: secret } : { confirmText: secret };
    try {
      if (mode === "delete") await axiosBase.delete("/api/settings/account", { data: body });
      else await axiosBase.post("/api/settings/deactivate", body);
      toast.success(mode === "delete" ? "Your account was deleted" : "Your account is deactivated");
      logout();
    } catch (e) {
      setErr(e.response?.data?.message || "Something went wrong");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="sc-card st-danger">
      {!mode ? (
        <div className="st-actions">
          <button className="sc-btn sc-btn-ghost" onClick={() => setMode("deactivate")}>Deactivate account</button>
          <button className="sc-btn sc-btn-danger" onClick={() => setMode("delete")}>Delete account</button>
        </div>
      ) : (
        <>
          <p className="sc-row-label" style={{ display: "flex", gap: 8, alignItems: "center", margin: "0 0 6px" }}>
            <ShieldAlert size={16} color="var(--sc-danger)" />
            {mode === "delete" ? "Permanently delete your account?" : "Deactivate your account?"}
          </p>
          <p className="sc-row-desc" style={{ margin: "0 0 14px" }}>
            {mode === "delete"
              ? "Your profile, posts, comments and stories are removed, and you leave all your groups. Messages you already sent stay in the other person’s chat. This can’t be undone."
              : "Your profile and posts are hidden from everyone and alerts stop. Sign in again whenever you’re ready to come back — everything will be as you left it."}
          </p>
          <Field label={hasPassword ? "Confirm with your password" : `Type ${word} to confirm`} id="danger-secret">
            {hasPassword
              ? <PasswordInput id="danger-secret" value={secret} onChange={setSecret} autoComplete="current-password" />
              : <input id="danger-secret" className="sc-input" value={secret} onChange={(e) => setSecret(e.target.value)} placeholder={word} />}
          </Field>
          {err && <Notice tone="error">{err}</Notice>}
          <div className="st-actions">
            <button className="sc-btn sc-btn-danger" disabled={busy || !secret} onClick={confirm}>
              {busy ? "Working…" : mode === "delete" ? "Delete forever" : "Deactivate"}
            </button>
            <button className="sc-btn sc-btn-ghost" onClick={() => { setMode(null); setSecret(""); setErr(""); }}>Cancel</button>
          </div>
        </>
      )}
    </div>
  );
}

export default function AccountSettings() {
  const { data, merge } = useSettingsData();
  const { user, updateUser } = useAuth();
  const account = data?.account || {};
  const hasPassword = account.hasPassword;

  return (
    <>
      <Section eyebrow="Account" title={hasPassword ? "Password" : "Set a password"} desc="Keep your account secure.">
        <PasswordForm hasPassword={hasPassword} onDone={() => merge("root", { account: { ...account, hasPassword: true } })} />
      </Section>

      <Section eyebrow="Account" title="Email address">
        <EmailForm
          email={account.email || user?.email}
          hasPassword={hasPassword}
          onDone={(email) => {
            merge("root", { account: { ...account, email } });
            if (user) updateUser({ ...user, email });
          }}
        />
      </Section>

      <Section eyebrow="Security" title="Where you’re signed in" desc="Sign out anything you don’t recognise.">
        <Devices />
      </Section>

      <Section eyebrow="Danger zone" title="Leave SpringsCircle">
        <DangerZone hasPassword={hasPassword} />
      </Section>
    </>
  );
}
