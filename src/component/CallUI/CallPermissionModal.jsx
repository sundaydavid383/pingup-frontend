import React, { useState } from "react";
import { MicOff, VideoOff, ShieldAlert, X, Phone } from "lucide-react";
import { mediaGuidance } from "../../utils/mediaPermissions";

/**
 * What to do when a call can't get a microphone.
 *
 * A toast that says "permission needed" and vanishes leaves people stuck —
 * nothing in the page tells them *where* the switch is. This walks through the
 * exact steps for the browser they're on, then lets them retry in place.
 */
const CallPermissionModal = ({
  reason,          // denied | missing | busy | insecure | unsupported | failed
  video = false,   // the call they were trying to place
  onRetry,         // re-request and dial again; omit to hide the button
  onVoiceInstead,  // offered when a video call failed for lack of a camera
  onClose,
}) => {
  const [retrying, setRetrying] = useState(false);
  if (!reason) return null;

  const g = mediaGuidance(reason, { video });
  const Icon = reason === "insecure" || reason === "unsupported"
    ? ShieldAlert
    : video ? VideoOff : MicOff;

  const retry = async () => {
    setRetrying(true);
    try {
      await onRetry?.();
    } finally {
      setRetrying(false);
    }
  };

  return (
    <>
      <div className="sc-overlay" onClick={onClose} />
      <div className="sc-modal" role="dialog" aria-modal="true" aria-labelledby="cpm-title">
        <div className="sc-modal-head">
          <button className="sc-icon-btn sc-modal-close" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
          <div className="sc-halo"><Icon size={24} /></div>
          <div className="sc-eyebrow">{g.eyebrow}</div>
          <h2 id="cpm-title" className="sc-display" style={{ fontSize: 22, margin: "6px 0 6px" }}>
            {g.title}
          </h2>
          <p className="sc-muted" style={{ fontSize: 14, lineHeight: 1.55, margin: 0 }}>{g.text}</p>
        </div>

        <div className="sc-modal-body">
          {g.steps.length > 0 && (
            <ol className="sc-steps" style={{ margin: "0 0 18px" }}>
              {g.steps.map((s) => <li key={s}>{s}</li>)}
            </ol>
          )}

          <div style={{ display: "grid", gap: 10 }}>
            {g.retry && onRetry && (
              <button
                className="sc-btn sc-btn-ember sc-btn-block"
                disabled={retrying}
                onClick={retry}
              >
                {retrying ? "Asking your browser…" : g.retry}
              </button>
            )}
            {video && onVoiceInstead && (reason === "missing" || reason === "busy") && (
              <button className="sc-btn sc-btn-ghost sc-btn-block" onClick={onVoiceInstead}>
                <Phone size={15} /> Place a voice call instead
              </button>
            )}
            <button className="sc-btn sc-btn-ghost sc-btn-block" onClick={onClose}>
              Not now
            </button>
          </div>
        </div>
      </div>
    </>
  );
};

export default CallPermissionModal;
