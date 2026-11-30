import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

/**
 * One place that decides which overlay owns the screen.
 *
 * The app grew a lot of independent floating things — the scripture sheet, the
 * Bible bar, the voice-search panel, the mini video player, the voice-note
 * card, the page guide, the support drawer — each deciding on its own when to
 * appear. They stacked on top of each other, fought over the same corner and
 * the same z-index, and left no way to tell which one you were looking at.
 *
 * Overlays now claim a slot instead. There are three lanes:
 *
 *   "stage"  a call, a meeting or a live room. Takes the whole screen and
 *            suppresses both other lanes while it's up.
 *   "dialog" something demanding attention, with a backdrop: the scripture
 *            sheet, the page guide, the support drawer, voice search.
 *            One at a time — opening one closes the one before it.
 *   "dock"   a small docked player in the corner: mini video, voice note,
 *            the Bible bar. One at a time, for the same reason.
 *
 * A dock keeps its state while a dialog or the stage is up; it just doesn't
 * paint. Dialogs genuinely close, because two half-finished dialogs is never
 * what anyone wants.
 */
const OverlayContext = createContext(null);

const LANES = ["stage", "dialog", "dock"];

export function OverlayProvider({ children }) {
  // lane → id of whatever currently holds it
  const [active, setActive] = useState({ stage: null, dialog: null, dock: null });
  // id → close callback, so a displaced overlay can tidy itself up
  const closersRef = useRef(new Map());
  const activeRef = useRef(active);
  activeRef.current = active;

  /**
   * Take a lane. Whatever held it is asked to close first.
   * @returns {() => void} release function
   */
  const claim = useCallback((lane, id, onClose) => {
    if (!LANES.includes(lane) || !id) return () => {};

    const previous = activeRef.current[lane];
    if (previous && previous !== id) {
      const closePrevious = closersRef.current.get(previous);
      closersRef.current.delete(previous);
      // Out of this render pass: a displaced overlay usually calls setState.
      if (closePrevious) setTimeout(closePrevious, 0);
    }

    if (onClose) closersRef.current.set(id, onClose);
    setActive((prev) => (prev[lane] === id ? prev : { ...prev, [lane]: id }));

    return () => {
      closersRef.current.delete(id);
      setActive((prev) => (prev[lane] === id ? { ...prev, [lane]: null } : prev));
    };
  }, []);

  const release = useCallback((lane, id) => {
    closersRef.current.delete(id);
    setActive((prev) => (prev[lane] === id ? { ...prev, [lane]: null } : prev));
  }, []);

  /** Close whatever holds a lane (used by "close everything" affordances). */
  const closeLane = useCallback((lane) => {
    const id = activeRef.current[lane];
    if (!id) return;
    const close = closersRef.current.get(id);
    closersRef.current.delete(id);
    setActive((prev) => ({ ...prev, [lane]: null }));
    close?.();
  }, []);

  const value = useMemo(() => ({
    active,
    claim,
    release,
    closeLane,
    /** Is this overlay the one allowed to paint right now? */
    holds: (lane, id) => active[lane] === id,
    stageBusy: Boolean(active.stage),
    dialogBusy: Boolean(active.dialog),
  }), [active, claim, release, closeLane]);

  return <OverlayContext.Provider value={value}>{children}</OverlayContext.Provider>;
}

export function useOverlay() {
  const ctx = useContext(OverlayContext);
  // Overlays are used in trees that may not have the provider (tests,
  // storybook). Degrade to "always allowed" rather than crashing.
  return ctx || {
    active: { stage: null, dialog: null, dock: null },
    claim: () => () => {},
    release: () => {},
    closeLane: () => {},
    holds: () => true,
    stageBusy: false,
    dialogBusy: false,
  };
}

/**
 * Drop-in for an overlay component.
 *
 *   const visible = useExclusiveOverlay("video-pip", wantsToShow, stop, "dock");
 *   if (!visible) return null;
 *
 * @param {string} id          unique name for this overlay
 * @param {boolean} wantsOpen  whether the overlay would like to be on screen
 * @param {() => void} onClose called when something else takes the lane
 * @param {"stage"|"dialog"|"dock"} lane
 * @returns {boolean} whether it may paint
 */
export function useExclusiveOverlay(id, wantsOpen, onClose, lane = "dialog") {
  const { claim, holds, stageBusy, dialogBusy } = useOverlay();
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!wantsOpen) return undefined;
    return claim(lane, id, () => onCloseRef.current?.());
  }, [wantsOpen, claim, lane, id]);

  if (!wantsOpen) return false;
  if (!holds(lane, id)) return false;
  // A call outranks everything; a dialog outranks the corner players.
  if (lane !== "stage" && stageBusy) return false;
  if (lane === "dock" && dialogBusy) return false;
  return true;
}

export default OverlayContext;
