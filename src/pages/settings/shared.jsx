import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from "react";
import { Check, Loader2 } from "lucide-react";
import axiosBase from "../../utils/axiosBase";
import { usePageVisibility } from "../../context/PageActivity";

/* ── Settings data: loaded once by the shell, shared by every section ── */
const SettingsDataContext = createContext(null);

export function SettingsDataProvider({ children }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const res = await axiosBase.get("/api/settings");
      setData(res.data);
    } catch (err) {
      setError(err.response?.data?.message || "Couldn't load your settings");
    }
  }, []);

  useEffect(() => { load(); }, [load]);
  // Coming back to Settings: refresh the values quietly (no skeleton, same tab and spot).
  usePageVisibility({ onShow: () => load() });

  /** Merge a partial update into the cached settings (after a successful save). */
  const merge = useCallback((path, values) => {
    setData((prev) => {
      if (!prev) return prev;
      if (path === "root") return { ...prev, ...values };
      return { ...prev, settings: { ...prev.settings, [path]: { ...(prev.settings?.[path] || {}), ...values } } };
    });
  }, []);

  return (
    <SettingsDataContext.Provider value={{ data, error, reload: load, merge }}>
      {children}
    </SettingsDataContext.Provider>
  );
}
export const useSettingsData = () => useContext(SettingsDataContext);

/**
 * Optimistic auto-save for toggles/selects: updates UI instantly, debounces the
 * request, rolls back + reports on failure.
 */
export function useAutoSave(saveFn, delay = 400) {
  const [status, setStatus] = useState("idle"); // idle | saving | saved | error
  const timer = useRef(null);
  const pending = useRef({});
  const rollbacks = useRef([]);

  const queue = useCallback((patch, rollback) => {
    pending.current = { ...pending.current, ...patch };
    if (rollback) rollbacks.current.push(rollback);
    clearTimeout(timer.current);
    setStatus("saving");
    timer.current = setTimeout(async () => {
      const body = pending.current;
      const undo = rollbacks.current;
      pending.current = {};
      rollbacks.current = [];
      try {
        await saveFn(body);
        setStatus("saved");
        setTimeout(() => setStatus((s) => (s === "saved" ? "idle" : s)), 1800);
      } catch {
        undo.reverse().forEach((fn) => fn());
        setStatus("error");
      }
    }, delay);
  }, [saveFn, delay]);

  useEffect(() => () => clearTimeout(timer.current), []);
  return { status, queue };
}

/* ── UI atoms ── */
export const Toggle = ({ checked, onChange, disabled, label }) => (
  <button
    type="button"
    role="switch"
    aria-checked={!!checked}
    aria-label={label}
    className="sc-toggle"
    disabled={disabled}
    onClick={() => onChange(!checked)}
  />
);

export const SaveStatus = ({ status }) => {
  if (status === "saving") return <span className="st-status"><Loader2 size={12} className="st-spin" /> Saving</span>;
  if (status === "saved") return <span className="st-status st-status-ok"><Check size={12} /> Saved</span>;
  if (status === "error") return <span className="st-status st-status-err">Couldn’t save — try again</span>;
  return null;
};

export const Section = ({ eyebrow, title, desc, status, children, action }) => (
  <section className="st-section">
    <header className="st-section-head">
      <div>
        {eyebrow && <div className="sc-eyebrow">{eyebrow}</div>}
        <h2 className="sc-display st-section-title">{title}</h2>
        {desc && <p className="st-section-desc">{desc}</p>}
      </div>
      <div className="st-section-aside">
        <SaveStatus status={status} />
        {action}
      </div>
    </header>
    {children}
  </section>
);

export const Row = ({ label, desc, children, htmlFor }) => (
  <div className="sc-row">
    <div style={{ minWidth: 0 }}>
      {htmlFor ? <label htmlFor={htmlFor} className="sc-row-label">{label}</label> : <div className="sc-row-label">{label}</div>}
      {desc && <div className="sc-row-desc">{desc}</div>}
    </div>
    <div style={{ flexShrink: 0 }}>{children}</div>
  </div>
);

export const Segment = ({ options, value, onChange, label }) => (
  <div className="sc-segment" role="group" aria-label={label}>
    {options.map((o) => (
      <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)}>
        {o.label}
      </button>
    ))}
  </div>
);

export const Field = ({ label, id, children, hint }) => (
  <div className="sc-field">
    <label className="sc-label" htmlFor={id}>{label}</label>
    {children}
    {hint && <p className="sc-row-desc" style={{ marginTop: 6 }}>{hint}</p>}
  </div>
);

export const Notice = ({ tone = "info", children }) => (
  <div className={`st-notice st-notice-${tone}`} role={tone === "error" ? "alert" : "status"}>{children}</div>
);

export const SkeletonSection = ({ rows = 4 }) => (
  <div className="st-section">
    <div className="sc-skel" style={{ height: 22, width: 180, marginBottom: 18 }} />
    <div className="sc-card">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="sc-skel" style={{ height: 40, margin: i ? "14px 0 0" : 0 }} />
      ))}
    </div>
  </div>
);

export const AUDIENCE = [
  { value: "public", label: "Everyone" },
  { value: "friends", label: "Connections" },
  { value: "private", label: "Only me" },
];
