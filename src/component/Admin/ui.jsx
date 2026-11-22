// Shared admin building blocks + data hooks.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { X, ChevronLeft, ChevronRight } from "lucide-react";
import axiosBase from "../../utils/axiosBase";

/* ── Data ── */
export function useAdminQuery(url, params = {}) {
  const [state, setState] = useState({ data: null, loading: true, error: null });
  const key = JSON.stringify(params);
  const seq = useRef(0);

  const load = useCallback(async () => {
    const id = ++seq.current;
    if (!url) {
      setState({ data: null, loading: false, error: null });
      return;
    }
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const res = await axiosBase.get(url, { params: JSON.parse(key) });
      if (id === seq.current) setState({ data: res.data, loading: false, error: null });
    } catch (err) {
      if (id === seq.current) setState((s) => ({ ...s, loading: false, error: err.response?.data?.message || "Couldn’t load this" }));
    }
  }, [url, key]);

  useEffect(() => { load(); }, [load]);
  return { ...state, reload: load };
}

export function useDebounced(value, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export const notifyChanged = () => window.dispatchEvent(new Event("adminDataChanged"));

export const timeAgo = (d) => {
  if (!d) return "—";
  const s = (Date.now() - new Date(d)) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 604800) return `${Math.floor(s / 86400)}d ago`;
  return new Date(d).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
};

/* ── Layout atoms ── */
export const PageHeader = ({ eyebrow, title, desc, actions }) => (
  <header className="ad-head">
    <div>
      {eyebrow && <div className="ad-eyebrow">{eyebrow}</div>}
      <h1 className="sc-display ad-title">{title}</h1>
      {desc && <p className="ad-desc">{desc}</p>}
    </div>
    {actions && <div className="ad-head-actions">{actions}</div>}
  </header>
);

export const Panel = ({ title, aside, children, className = "", flush }) => (
  <section className={`ad-panel ${flush ? "ad-panel-flush" : ""} ${className}`}>
    {(title || aside) && (
      <div className="ad-panel-head">
        {title && <h2 className="ad-panel-title">{title}</h2>}
        {aside}
      </div>
    )}
    {children}
  </section>
);

export const Stat = ({ label, value, sub, tone, icon: Icon }) => (
  <div className={`ad-stat${tone ? ` ad-stat-${tone}` : ""}`}>
    <div className="ad-stat-top">
      <span className="ad-stat-label">{label}</span>
      {Icon && <Icon size={16} />}
    </div>
    <div className="sc-display ad-stat-value">{value ?? "—"}</div>
    {sub && <div className="ad-stat-sub">{sub}</div>}
  </div>
);

export const Trend = ({ value, suffix = "vs previous period" }) => {
  if (value === undefined || value === null) return null;
  const up = value >= 0;
  return (
    <span className={`ad-trend ${up ? "up" : "down"}`}>
      {up ? "▲" : "▼"} {Math.abs(value)}% <em>{suffix}</em>
    </span>
  );
};

export const Badge = ({ tone = "dim", children }) => <span className={`ad-badge ad-badge-${tone}`}>{children}</span>;

export const Avatar = ({ user, size = 34 }) => {
  const name = user?.name || "?";
  const ini = name.split(" ").map((p) => p[0]).filter(Boolean).slice(0, 2).join("").toUpperCase();
  return user?.profilePicUrl ? (
    <img src={user.profilePicUrl} alt="" className="ad-avatar" style={{ width: size, height: size }} />
  ) : (
    <span className="ad-avatar ad-avatar-fb" style={{ width: size, height: size, background: user?.profilePicBackground || "var(--ad-hover)", fontSize: size * 0.38 }}>{ini}</span>
  );
};

export const Empty = ({ icon: Icon, title, text }) => (
  <div className="ad-empty">
    {Icon && <Icon size={26} />}
    <div className="ad-empty-title">{title}</div>
    {text && <p>{text}</p>}
  </div>
);

export const ErrorBox = ({ message, onRetry }) => (
  <div className="ad-empty" role="alert">
    <div className="ad-empty-title">{message}</div>
    {onRetry && <button className="ad-btn ad-btn-ghost" onClick={onRetry}>Try again</button>}
  </div>
);

export const SkeletonRows = ({ n = 6 }) => (
  <div style={{ padding: 16 }}>{Array.from({ length: n }).map((_, i) => <div key={i} className="ad-skel" style={{ height: 44, marginTop: i ? 10 : 0 }} />)}</div>
);

export const Pager = ({ page, pages, total, onPage, unit = "items" }) => (
  <div className="ad-pager">
    <span>{total?.toLocaleString?.() ?? 0} {unit}</span>
    <div>
      <button className="ad-icon-btn" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page"><ChevronLeft size={16} /></button>
      <span className="ad-pager-num">{page} / {pages}</span>
      <button className="ad-icon-btn" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Next page"><ChevronRight size={16} /></button>
    </div>
  </div>
);

export const Tabs = ({ value, onChange, options }) => (
  <div className="ad-tabs" role="tablist">
    {options.map((o) => (
      <button key={o.value} role="tab" aria-selected={value === o.value} onClick={() => onChange(o.value)}>
        {o.label}{o.count > 0 && <span className="ad-tab-count">{o.count}</span>}
      </button>
    ))}
  </div>
);

export const Drawer = ({ open, onClose, title, children, footer }) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <>
      <div className="ad-scrim ad-scrim-show" onClick={onClose} />
      <aside className="ad-drawer" role="dialog" aria-modal="true" aria-label={title}>
        <div className="ad-drawer-head">
          <h2 className="sc-display">{title}</h2>
          <button className="ad-icon-btn" onClick={onClose} aria-label="Close"><X size={16} /></button>
        </div>
        <div className="ad-drawer-body">{children}</div>
        {footer && <div className="ad-drawer-foot">{footer}</div>}
      </aside>
    </>
  );
};

/** Confirmation dialog with an optional reason field. */
export const Confirm = ({ open, title, text, confirmLabel = "Confirm", danger, withReason, reasonLabel = "Reason (shared with the member)", onCancel, onConfirm, children }) => {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) setReason(""); }, [open]);
  if (!open) return null;
  const go = async () => {
    setBusy(true);
    try { await onConfirm(reason); } finally { setBusy(false); }
  };
  return (
    <>
      <div className="ad-scrim ad-scrim-show" style={{ zIndex: 60 }} onClick={onCancel} />
      <div className="ad-dialog" role="alertdialog" aria-modal="true" aria-label={title}>
        <h2 className="sc-display">{title}</h2>
        {text && <p>{text}</p>}
        {children}
        {withReason && (
          <label className="ad-field">
            <span>{reasonLabel}</span>
            <textarea className="ad-input" rows={3} value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} />
          </label>
        )}
        <div className="ad-dialog-actions">
          <button className="ad-btn ad-btn-ghost" onClick={onCancel} disabled={busy}>Cancel</button>
          <button className={`ad-btn ${danger ? "ad-btn-danger" : "ad-btn-primary"}`} onClick={go} disabled={busy}>{busy ? "Working…" : confirmLabel}</button>
        </div>
      </div>
    </>
  );
};

/** Lightweight toast for admin actions. */
export function useToast() {
  const [toast, setToast] = useState(null);
  const show = useCallback((message, tone = "ok") => {
    setToast({ message, tone, id: Date.now() });
  }, []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);
  const node = toast ? <div className={`ad-toast ad-toast-${toast.tone}`} role="status">{toast.message}</div> : null;
  return { show, node };
}

export const errMsg = (e, fallback = "Something went wrong") => e?.response?.data?.message || fallback;
