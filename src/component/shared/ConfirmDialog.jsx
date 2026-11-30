import React, { useEffect, useRef } from "react";

/**
 * One themed confirmation dialog for destructive and irreversible actions.
 *
 * Replaces four near-identical hand-built cards in ChatBox (block, clear
 * chat, report, delete) that hardcoded white backgrounds and so were
 * unreadable in dark mode, plus the raw window.alert() the mute action
 * used for its result.
 *
 * Behaviour it gets right that the old cards did not: focus moves into the
 * dialog and is trapped, Escape closes, the backdrop click closes, and the
 * confirm button is disabled while the action is in flight.
 */
export default function ConfirmDialog({
  open = true,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  tone = "danger", // "danger" | "primary"
  busy = false,
  busyLabel,
  disabled = false,
  onConfirm,
  onCancel,
  children,
}) {
  const panelRef = useRef(null);
  const confirmRef = useRef(null);
  const restoreRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    restoreRef.current = document.activeElement;
    // Focus the safest control, not the destructive one.
    const first = panelRef.current?.querySelector(
      'input, [data-autofocus="true"]'
    );
    (first || confirmRef.current)?.focus();

    const onKey = (e) => {
      if (e.key === "Escape" && !busy) {
        e.stopPropagation();
        onCancel?.();
        return;
      }
      if (e.key !== "Tab") return;
      // Keep Tab inside the dialog.
      const focusables = panelRef.current?.querySelectorAll(
        'button:not(:disabled), a[href], input:not(:disabled), [tabindex]:not([tabindex="-1"])'
      );
      if (!focusables?.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      if (restoreRef.current instanceof HTMLElement) restoreRef.current.focus();
    };
  }, [open, busy, onCancel]);

  if (!open) return null;

  return (
    <div
      className="cv-dialog-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onCancel?.();
      }}
    >
      <div
        ref={panelRef}
        className="cv-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="cv-dialog-title"
      >
        <h3 id="cv-dialog-title">{title}</h3>
        {description && <p>{description}</p>}
        {children}
        <div className="cv-dialog-actions">
          <button
            type="button"
            className="cv-btn cv-btn-ghost"
            onClick={onCancel}
            disabled={busy}
          >
            {cancelLabel}
          </button>
          <button
            ref={confirmRef}
            type="button"
            className={`cv-btn ${tone === "danger" ? "cv-btn-danger" : "cv-btn-primary"}`}
            onClick={onConfirm}
            disabled={busy || disabled}
          >
            {busy ? busyLabel || "Working…" : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
