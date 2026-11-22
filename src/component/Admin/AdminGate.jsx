import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ShieldOff, ShieldCheck, Mail, RefreshCw } from "lucide-react";
import axiosBase from "../../utils/axiosBase";
import "./admin.css";

const AdminContext = createContext(null);
export const useAdmin = () => useContext(AdminContext);

const STORE_KEY = "adminSession";

const readSession = (userId) => {
  try {
    const s = JSON.parse(localStorage.getItem(STORE_KEY) || "null");
    if (!s || s.userId !== userId || s.exp < Date.now()) return null;
    return s.token;
  } catch {
    return null;
  }
};
const saveSession = (userId, token, ttlSec) => {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify({ userId, token, exp: Date.now() + ttlSec * 1000 }));
  } catch { /* storage unavailable: session lasts for this page only */ }
};
const clearSession = () => {
  try { localStorage.removeItem(STORE_KEY); } catch { /* ignore */ }
};

const isAdminUrl = (url = "") => /\/?api\/admin\//.test(url);

/**
 * Server-verified access to the admin console:
 *   1. /api/admin/me   — the account must be an admin or moderator
 *   2. emailed 6-digit code → short-lived admin session (X-Admin-Session header)
 * The client-side user object is never trusted for access.
 */
export default function AdminGate({ children }) {
  const [state, setState] = useState({ phase: "loading", admin: null });
  const tokenRef = useRef(null);

  // Attach the admin session to admin API calls; drop back to the code screen if it lapses.
  useEffect(() => {
    const reqId = axiosBase.interceptors.request.use((config) => {
      if (tokenRef.current && isAdminUrl(config.url)) config.headers["X-Admin-Session"] = tokenRef.current;
      return config;
    });
    const resId = axiosBase.interceptors.response.use(
      (r) => r,
      (error) => {
        if (error.response?.status === 403 && error.response?.data?.code === "ADMIN_OTP_REQUIRED") {
          tokenRef.current = null;
          clearSession();
          setState((s) => (s.admin ? { ...s, phase: "otp" } : s));
        }
        return Promise.reject(error);
      }
    );
    return () => {
      axiosBase.interceptors.request.eject(reqId);
      axiosBase.interceptors.response.eject(resId);
    };
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const me = await axiosBase.get("/api/admin/me");
        if (!alive) return;
        const admin = me.data.user;
        const saved = readSession(String(admin._id));
        if (saved) {
          tokenRef.current = saved;
          try {
            await axiosBase.get("/api/admin/session");
            if (alive) setState({ phase: "ready", admin });
            return;
          } catch {
            /* expired or bound to an older login — ask for a new code */
          }
        }
        if (alive) setState({ phase: "otp", admin });
      } catch {
        if (alive) setState({ phase: "denied", admin: null });
      }
    })();
    return () => { alive = false; };
  }, []);

  const onVerified = useCallback((token, ttl) => {
    tokenRef.current = token;
    saveSession(String(state.admin._id), token, ttl);
    setState((s) => ({ ...s, phase: "ready" }));
  }, [state.admin]);

  const lock = useCallback(() => {
    tokenRef.current = null;
    clearSession();
    setState((s) => ({ ...s, phase: "otp" }));
  }, []);

  if (state.phase === "loading") {
    return (
      <div className="ad-gate">
        <div className="ad-spinner" aria-label="Checking access" />
      </div>
    );
  }
  if (state.phase === "denied") {
    return (
      <div className="ad-gate">
        <div className="ad-gate-card">
          <ShieldOff size={28} />
          <h1 className="sc-display">Admins only</h1>
          <p>Your account doesn’t have access to the admin console. If you think it should, ask an existing admin to change your role.</p>
          <Link to="/" className="ad-btn ad-btn-primary">Back to SpringsCircle</Link>
        </div>
      </div>
    );
  }
  if (state.phase === "otp") {
    return <OtpScreen admin={state.admin} onVerified={onVerified} />;
  }
  return <AdminContext.Provider value={{ ...state.admin, lock }}>{children}</AdminContext.Provider>;
}

/* ── Email code step ─────────────────────────────────────────────────────── */
function OtpScreen({ admin, onVerified }) {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState("");
  const [cooldown, setCooldown] = useState(0);
  const [sent, setSent] = useState(false);
  const inputRef = useRef(null);
  const sentOnce = useRef(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const send = useCallback(async () => {
    setSending(true);
    setError("");
    try {
      const r = await axiosBase.post("/api/admin/otp/send");
      setEmail(r.data.email);
      setCooldown(r.data.retryAfter || 60);
      setSent(true);
    } catch (e) {
      const d = e.response?.data || {};
      if (d.code === "OTP_COOLDOWN") {
        // A code was sent moments ago (e.g. page reload) — it's still valid.
        setEmail(d.email || "");
        setCooldown(d.retryAfter || 60);
        setSent(true);
      } else {
        setError(d.message || "We couldn’t send the code. Try again.");
      }
    } finally {
      setSending(false);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, []);

  useEffect(() => {
    if (sentOnce.current) return; // StrictMode runs effects twice in dev
    sentOnce.current = true;
    send();
  }, [send]);

  const verify = async (value = code) => {
    if (value.length !== 6 || verifying) return;
    setVerifying(true);
    setError("");
    try {
      const r = await axiosBase.post("/api/admin/otp/verify", { code: value });
      onVerified(r.data.adminToken, r.data.expiresIn || 43200);
    } catch (e) {
      setError(e.response?.data?.message || "That code didn’t work.");
      setCode("");
      inputRef.current?.focus();
    } finally {
      setVerifying(false);
    }
  };

  const onChange = (e) => {
    const v = e.target.value.replace(/\D/g, "").slice(0, 6);
    setCode(v);
    if (v.length === 6) verify(v);
  };

  return (
    <div className="ad-gate">
      <form className="ad-gate-card ad-otp" onSubmit={(e) => { e.preventDefault(); verify(); }}>
        <div className="ad-otp-icon"><ShieldCheck size={24} /></div>
        <h1 className="sc-display">Confirm it’s you</h1>
        <p>
          {sent ? (
            <>We emailed a 6-digit code to <strong>{email || "your email"}</strong>. Enter it to open the admin console.</>
          ) : sending ? (
            "Sending a code to your email…"
          ) : (
            "We’ll email you a code to open the admin console."
          )}
        </p>

        <input
          ref={inputRef}
          className="ad-input ad-otp-input"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="\d{6}"
          maxLength={6}
          placeholder="••••••"
          value={code}
          onChange={onChange}
          disabled={verifying}
          aria-label="6-digit code"
        />

        {error && <div className="ad-otp-error" role="alert">{error}</div>}

        <button type="submit" className="ad-btn ad-btn-primary ad-otp-submit" disabled={code.length !== 6 || verifying}>
          {verifying ? "Checking…" : "Open admin console"}
        </button>

        <div className="ad-otp-foot">
          <button type="button" className="ad-otp-link" onClick={send} disabled={sending || cooldown > 0}>
            {sending ? <><RefreshCw size={13} className="ad-spin" /> Sending…</> : cooldown > 0 ? `Resend code in ${cooldown}s` : <><Mail size={13} /> Resend code</>}
          </button>
          <Link to="/" className="ad-otp-link">Back to app</Link>
        </div>
        <p className="ad-otp-note">
          Signed in as {admin?.name}. The code expires in 10 minutes. Your admin session lasts 12 hours on this device.
        </p>
      </form>
    </div>
  );
}
