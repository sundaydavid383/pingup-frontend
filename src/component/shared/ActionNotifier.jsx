import React from 'react';
import "../../styles/ui.css"

const ActionNotifier = ({ action, onConfirm, onCancel }) => {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: "rgba(15, 23, 42, 0.78)", backdropFilter: "blur(8px)" }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="action-notifier-title"
        aria-describedby="action-notifier-description"
        className="w-full max-w-sm overflow-hidden rounded-2xl p-6 shadow-2xl"
        style={{
          background: "var(--bg-light)",
          border: "1px solid rgba(var(--primary-rgb), 0.35)",
          color: "var(--text-main)",
          boxShadow: "0 24px 70px rgba(0, 0, 0, 0.4)",
        }}
      >
        <div className="mb-5 flex flex-col items-center text-center">
          <div
            className="mb-4 flex h-12 w-12 items-center justify-center rounded-full"
            style={{ background: "rgba(239, 68, 68, 0.12)", color: "var(--error)" }}
            aria-hidden="true"
          >
            <svg viewBox="0 0 24 24" fill="none" className="h-6 w-6" stroke="currentColor" strokeWidth="1.8">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4m0 4h.01M10.3 3.9 1.8 18.6A1.6 1.6 0 0 0 3.2 21h17.6a1.6 1.6 0 0 0 1.4-2.4L13.7 3.9a2 2 0 0 0-3.4 0Z" />
            </svg>
          </div>
          <h2 id="action-notifier-title" className="mb-2 text-lg font-semibold">
            Confirm this action
          </h2>
          <p id="action-notifier-description" className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            Do you want to <span className="font-semibold" style={{ color: "var(--error)" }}>{action}</span>?
          </p>
        </div>
        <div className="flex gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 rounded-xl px-4 py-2.5 text-sm font-medium transition hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
            style={{
              background: "var(--input-bg)",
              border: "1px solid var(--input-border)",
              color: "var(--text-main)",
            }}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="flex-1 rounded-xl px-4 py-2.5 text-sm font-semibold text-white transition hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--error)] focus-visible:ring-offset-2"
            style={{
              background: "var(--error)",
              "--tw-ring-offset-color": "var(--bg-light)",
            }}
          >
            Yes, continue
          </button>
        </div>
      </div>
    </div>
  );
};

export default ActionNotifier;