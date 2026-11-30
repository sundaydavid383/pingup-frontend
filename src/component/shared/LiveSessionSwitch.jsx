import React, { useCallback, useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  MonitorPlay,
  ArrowRightLeft,
  X,
  Radio,
  Users,
  PhoneCall,
} from "lucide-react";
import { useMeet } from "../../context/MeetContext";
import { useLive } from "../../context/LiveContext";
import { CallContext } from "../../context/CallContext";
import { useExclusiveOverlay, useOverlay } from "../../context/OverlayContext";
import {
  CAN_RESUME,
  SESSION_LABELS,
  heldElsewhere,
  onConflict,
  onSessionChange,
  requestHandoff,
} from "../../utils/liveSessionLock";
import "../../styles/livesessionswitch.css";

const ICONS = {
  meeting: Users,
  host: Radio,
  watch: MonitorPlay,
  call: PhoneCall,
  answer: PhoneCall,
};

/** "a group call" / "your live video" — reads naturally mid-sentence. */
const describe = (session) => {
  const kind = SESSION_LABELS[session?.kind] || "live session";
  if (session?.kind === "host") return `your ${kind}`;
  return `a ${kind}`;
};

/**
 * Keeps one live session per person, however many tabs they have open.
 *
 * Two tabs in a call at once is a genuine fault: two cameras, two microphones,
 * audio feeding back between your own streams, and the server seeing one
 * person twice in the same room. Browsers make it easy to land in — duplicate
 * a tab, or open the app again from a notification — and nothing in the UI
 * used to say so.
 *
 * `liveSessionLock` holds the claim; this is its face:
 *
 *   • You try to start a call while another tab is in one → a dialog, with the
 *     choice spelled out: move that session to this tab, leave it and start
 *     the new one, or stay put.
 *   • A session is simply running in a tab you're not looking at → a quiet
 *     bar at the top offering to bring it here.
 */
export default function LiveSessionSwitch() {
  const meet = useMeet();
  const live = useLive();
  const callCtx = useContext(CallContext);
  const { stageBusy } = useOverlay();

  const [holder, setHolder] = useState(() => heldElsewhere());
  const [conflict, setConflict] = useState(null); // { holder, attempt }
  const [busy, setBusy] = useState("");
  const [dismissed, setDismissed] = useState(null);

  const meetRef = useRef(meet);
  const liveRef = useRef(live);
  const callRef = useRef(callCtx);
  meetRef.current = meet;
  liveRef.current = live;
  callRef.current = callCtx;

  /* ── Who holds the session ────────────────────────────────────────── */
  useEffect(() => onSessionChange(() => setHolder(heldElsewhere())), []);

  /* A claim can also lapse quietly — a tab that crashed stops its heartbeat
     and nobody broadcasts anything. Only poll while we think one exists. */
  useEffect(() => {
    if (!holder) return undefined;
    const t = setInterval(() => setHolder(heldElsewhere()), 4000);
    return () => clearInterval(t);
  }, [holder]);

  useEffect(() => onConflict((detail) => detail && setConflict(detail)), []);

  /* ── Starting things here ─────────────────────────────────────────── */

  /** Pick up a session that was running in the other tab. */
  const resume = useCallback((session) => {
    if (!session) return;
    if (session.kind === "meeting") {
      meetRef.current?.openMeeting?.(session.id, {
        groupName: session.label,
        video: session.video !== false,
      });
    } else if (session.kind === "watch") {
      liveRef.current?.watch?.(session.id);
    }
    // "host" and "call" can't be moved — see `CAN_RESUME`.
  }, []);

  /** Do the thing that was refused a moment ago. */
  const startAttempt = useCallback((attempt) => {
    if (!attempt) return;
    const manager = callRef.current?.callManagerRef?.current;
    switch (attempt.kind) {
      case "meeting":
        meetRef.current?.openMeeting?.(attempt.id, {
          groupName: attempt.label,
          video: attempt.video !== false,
        });
        break;
      case "watch":
        liveRef.current?.watch?.(attempt.id);
        break;
      case "host":
        liveRef.current?.openStudio?.();
        break;
      case "call":
        manager?.initiateCall?.(attempt.id, attempt.label, attempt.video ? "video" : "audio");
        break;
      case "answer":
        // Still ringing here unless the caller gave up in the meantime.
        manager?.acceptCall?.();
        break;
      default:
        break;
    }
  }, []);

  /**
   * End the other tab's session, then run `next` here.
   *
   * The handoff is confirmed by the holding tab, so its camera is off and it
   * has left the room before we join — joining first would briefly put two of
   * the same person in one call.
   */
  const handOver = useCallback(
    async (label, next) => {
      setBusy(label);
      try {
        await requestHandoff();
      } finally {
        setBusy("");
        setConflict(null);
        setHolder(heldElsewhere());
      }
      next?.();
    },
    []
  );

  /* ── The dialog: something was refused ───────────────────────────── */
  const conflictOpen = Boolean(conflict) && !stageBusy;
  const showDialog = useExclusiveOverlay(
    "live-session-switch",
    conflictOpen,
    () => setConflict(null),
    "dialog"
  );

  if (showDialog && conflict) {
    const { holder: other, attempt } = conflict;
    const Icon = ICONS[other.kind] || MonitorPlay;
    // Clicking into the very meeting that's already open elsewhere: there's
    // only one sensible action, so don't offer a false choice.
    const sameThing = other.kind === attempt.kind && other.id === attempt.id;
    const canMove = CAN_RESUME[other.kind];

    return createPortal(
      <div className="lss-scrim" role="presentation">
        <div className="lss-card" role="dialog" aria-modal="true" aria-labelledby="lss-title">
          <span className="lss-badge" aria-hidden="true"><Icon size={20} /></span>

          <h2 className="lss-title" id="lss-title">
            {sameThing
              ? `This ${SESSION_LABELS[other.kind]} is open in another tab`
              : `You're already in ${describe(other)}`}
          </h2>

          <p className="lss-text">
            {other.label ? <strong>{other.label}</strong> : `A ${SESSION_LABELS[other.kind]}`}
            {" is running in another tab. "}
            {sameThing
              ? "Move it here and that tab will leave the room first, so you don't end up in it twice."
              : "Only one can be live at a time — two would mean two cameras, two microphones, and your own audio echoing back."}
          </p>

          <div className="lss-actions">
            {sameThing ? (
              <button
                type="button"
                className="lss-btn is-primary"
                disabled={Boolean(busy)}
                onClick={() => handOver("move", () => resume(other))}
              >
                <ArrowRightLeft size={15} />
                {busy === "move" ? "Moving…" : "Move it to this tab"}
              </button>
            ) : (
              <>
                {canMove && (
                  <button
                    type="button"
                    className="lss-btn is-ghost"
                    disabled={Boolean(busy)}
                    onClick={() => handOver("move", () => resume(other))}
                  >
                    {busy === "move" ? "Moving…" : `Bring that ${SESSION_LABELS[other.kind]} here`}
                  </button>
                )}
                <button
                  type="button"
                  className="lss-btn is-primary"
                  disabled={Boolean(busy)}
                  onClick={() => handOver("start", () => startAttempt(attempt))}
                >
                  {busy === "start"
                    ? "Ending that one…"
                    : attempt.kind === "answer"
                    ? "Leave it and answer"
                    : `Leave it and start ${attempt.kind === "meeting" ? "this call" : "this one"}`}
                </button>
              </>
            )}
          </div>

          <button
            type="button"
            className="lss-cancel"
            onClick={() => setConflict(null)}
            disabled={Boolean(busy)}
          >
            Stay as we are
          </button>
        </div>
      </div>,
      document.body
    );
  }

  /* ── The quiet bar: a session is live in a tab you're not looking at ─ */
  const key = holder ? `${holder.tabId}:${holder.kind}:${holder.id}` : null;
  if (!holder || stageBusy || conflict || dismissed === key) return null;

  const Icon = ICONS[holder.kind] || MonitorPlay;
  const movable = CAN_RESUME[holder.kind];

  return createPortal(
    <div className="lss-bar" role="status">
      <span className="lss-bar-dot" aria-hidden="true" />
      <span className="lss-bar-icon" aria-hidden="true"><Icon size={15} /></span>

      <p className="lss-bar-text">
        {holder.label ? <strong>{holder.label}</strong> : `A ${SESSION_LABELS[holder.kind]}`}
        <span className="lss-bar-sub">
          {movable ? " is live in another tab" : " is live in another tab — switch to it to take part"}
        </span>
      </p>

      {movable && (
        <button
          type="button"
          className="lss-bar-btn"
          disabled={Boolean(busy)}
          onClick={() => handOver("move", () => resume(holder))}
        >
          <ArrowRightLeft size={13} />
          {busy === "move" ? "Moving…" : "Bring it here"}
        </button>
      )}

      <button
        type="button"
        className="lss-bar-close"
        onClick={() => setDismissed(key)}
        aria-label="Dismiss"
        title="Dismiss"
      >
        <X size={13} />
      </button>
    </div>,
    document.body
  );
}
