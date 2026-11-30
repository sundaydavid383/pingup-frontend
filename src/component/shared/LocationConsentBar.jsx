import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MapPin, X, Check, ChevronDown, ShieldCheck, AlertTriangle } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { useOverlay } from "../../context/OverlayContext";
import axiosBase from "../../utils/axiosBase";
import { resolveLocation } from "../../utils/location";
import {
  LOCATION_USES,
  REASON_TEXT,
  classifyLocationError,
  hasGeolocation,
  isSecureForLocation,
  locationGuidance,
  onLocationWanted,
  queryLocationPermission,
  readConsent,
  acceptConsent,
  declineConsent,
  snoozeConsent,
} from "../../utils/locationConsent";
import "../../styles/locationconsentbar.css";

/** How long the thank-you stays up before it slides away by itself. */
const DONE_MS = 2600;

/**
 * Our own ask for location, shown before the browser's.
 *
 * The browser's permission panel is two buttons and a domain name — it never
 * says what the site wants a position *for*, and it only ever appears once.
 * Refusing it is effectively permanent, because it won't come back and
 * reversing it means finding the site settings. So this bar goes first: it
 * names the three features that use a city, and only when someone presses
 * Allow here do we touch `navigator.geolocation` and let the browser panel
 * appear. "Not now" keeps quiet for a week instead of burning the one ask.
 *
 * It appears on demand: `wantLocation(reason)` from `utils/location.js` is
 * what raises it, so it only shows up when a feature genuinely wanted a
 * position and we didn't have one.
 */
export default function LocationConsentBar({ enabled = true }) {
  const { user } = useAuth();
  const { stageBusy } = useOverlay();

  // "hidden" | "ask" | "prompting" | "done" | "blocked"
  const [phase, setPhase] = useState("hidden");
  const [reason, setReason] = useState("feed");
  const [guide, setGuide] = useState(null);
  const [showUses, setShowUses] = useState(false);
  const [leaving, setLeaving] = useState(false);

  const timerRef = useRef(null);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  const clearTimer = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
  };
  useEffect(() => clearTimer, []);

  const close = useCallback(() => {
    setLeaving(true);
    clearTimer();
    timerRef.current = setTimeout(() => {
      setPhase("hidden");
      setLeaving(false);
      setGuide(null);
      setShowUses(false);
    }, 220);
  }, []);

  /* ── Deciding whether there's anything to ask ─────────────────────── */
  useEffect(() => {
    if (!enabled || !user?._id) return undefined;

    return onLocationWanted(async ({ reason: why }) => {
      // Don't stack asks, and don't interrupt one in flight.
      if (phaseRef.current !== "hidden") return;
      if (!hasGeolocation() || !isSecureForLocation()) return;

      const consent = readConsent();
      // Snoozed or turned down: stay quiet until that lapses or Settings
      // resets it. Nagging is what makes people block a site outright.
      if (consent.state === "snoozed" || consent.state === "declined") return;

      const perm = await queryLocationPermission();
      if (perm === "granted") return; // nothing to ask — the read is silent

      if (perm === "denied") {
        // Only worth explaining to someone who already said yes to us; if
        // they never agreed in the first place, this bar has no business
        // appearing.
        if (consent.state !== "accepted") return;
        setGuide(locationGuidance("denied"));
        setReason(why || "feed");
        setPhase("blocked");
        return;
      }

      setReason(why || "feed");
      setPhase("ask");
    });
  }, [enabled, user?._id]);

  /** Send the resolved place up so "near you" and the profile city can use it. */
  const publish = useCallback(
    async (data) => {
      if (!user?._id) return;
      try {
        await axiosBase.get("/api/user/getlocation", {
          params: {
            userId: user._id,
            currentCity: data.city,
            country: data.country,
            latitude: data.latitude,
            longitude: data.longitude,
          },
        });
      } catch (err) {
        // The coordinates are cached locally either way; the next feed load
        // will send them.
        console.warn("⚠️ Couldn't save your location:", err?.message || err);
      }
    },
    [user?._id]
  );

  /** The one place in the app that may make the browser panel appear. */
  const allow = useCallback(async () => {
    acceptConsent(); // so a reload doesn't ask again from scratch
    setPhase("prompting");
    try {
      const data = await resolveLocation();
      await publish(data);
      setPhase("done");
      clearTimer();
      timerRef.current = setTimeout(close, DONE_MS);
    } catch (err) {
      const why = classifyLocationError(err);
      if (why === "denied") declineConsent(); // don't re-ask a refusal
      setGuide(locationGuidance(why));
      setPhase("blocked");
    }
  }, [close, publish]);

  const notNow = useCallback(() => {
    snoozeConsent();
    close();
  }, [close]);

  const dismissBlocked = useCallback(() => {
    snoozeConsent();
    close();
  }, [close]);

  /* Escape behaves like "Not now" — never like Allow. */
  useEffect(() => {
    if (phase === "hidden" || phase === "prompting") return undefined;
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      if (phaseRef.current === "ask") notNow();
      else close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase, notNow, close]);

  // A call, a meeting or a live room owns the screen outright.
  if (phase === "hidden" || stageBusy) return null;

  const retry = () => {
    setGuide(null);
    setPhase("ask");
  };

  return createPortal(
    <div
      className={`lcb${leaving ? " is-leaving" : ""} lcb--${phase}`}
      role="dialog"
      aria-live="polite"
      aria-label="Location permission"
    >
      <span className="lcb-icon" aria-hidden="true">
        {phase === "done" ? (
          <Check size={18} />
        ) : phase === "blocked" ? (
          <AlertTriangle size={18} />
        ) : (
          <MapPin size={18} />
        )}
      </span>

      <div className="lcb-body">
        {/* ── The ask ─────────────────────────────────────────────── */}
        {phase === "ask" && (
          <>
            <p className="lcb-title">Share your location?</p>
            <p className="lcb-text">
              SpringsCircle would like your approximate location{" "}
              {REASON_TEXT[reason] || REASON_TEXT.feed}. Only your city is saved
              to your profile, never a live position.
            </p>

            <button
              type="button"
              className={`lcb-disclose${showUses ? " is-open" : ""}`}
              onClick={() => setShowUses((v) => !v)}
              aria-expanded={showUses}
            >
              What it's used for <ChevronDown size={13} />
            </button>

            {showUses && (
              <ul className="lcb-uses">
                {LOCATION_USES.map((use) => (
                  <li key={use}>{use}</li>
                ))}
              </ul>
            )}
          </>
        )}

        {/* ── Waiting on the browser panel ────────────────────────── */}
        {phase === "prompting" && (
          <>
            <p className="lcb-title">Your browser is asking now</p>
            <p className="lcb-text">
              Choose <strong>Allow</strong> in the panel your browser just
              opened — usually at the top of the window, or at the bottom on a
              phone.
            </p>
          </>
        )}

        {/* ── Granted ─────────────────────────────────────────────── */}
        {phase === "done" && (
          <>
            <p className="lcb-title">Thank you — you're all set</p>
            <p className="lcb-text">
              You'll start seeing posts and members from your area. You can turn
              this off any time in Settings.
            </p>
          </>
        )}

        {/* ── Refused, or it failed ───────────────────────────────── */}
        {phase === "blocked" && guide && (
          <>
            <p className="lcb-title">{guide.title}</p>
            <p className="lcb-text">{guide.text}</p>
            {guide.steps.length > 0 && (
              <ol className="lcb-steps">
                {guide.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            )}
          </>
        )}
      </div>

      <div className="lcb-actions">
        {phase === "ask" && (
          <>
            <button type="button" className="lcb-btn is-ghost" onClick={notNow}>
              Not now
            </button>
            <button type="button" className="lcb-btn is-primary" onClick={allow}>
              <ShieldCheck size={15} />
              Allow location
            </button>
          </>
        )}

        {phase === "prompting" && <span className="lcb-spinner" aria-label="Waiting" />}

        {phase === "blocked" && (
          <>
            <button type="button" className="lcb-btn is-ghost" onClick={dismissBlocked}>
              Dismiss
            </button>
            {guide?.retry && (
              <button type="button" className="lcb-btn is-primary" onClick={retry}>
                {guide.retry}
              </button>
            )}
          </>
        )}
      </div>

      {phase !== "prompting" && (
        <button
          type="button"
          className="lcb-close"
          onClick={phase === "ask" ? notNow : close}
          aria-label="Close"
          title="Close"
        >
          <X size={14} />
        </button>
      )}
    </div>,
    document.body
  );
}
