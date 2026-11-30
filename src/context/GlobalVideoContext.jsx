import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from "react";

/**
 * Hand-off between an inline video and the floating mini player.
 *
 * Only one of the two ever owns playback:
 *  • in view   → the inline <video> inside the post plays.
 *  • scrolled out while playing → `detach()` records where we were, the inline
 *    element pauses, and the floating player picks up at the same second.
 *  • scrolled back → `attach()` hands the clock back to the inline element.
 *  • cancelled  → `stop()` clears everything and remembers the src, so the
 *    inline player that just lost focus won't immediately grab it again.
 */
const GlobalVideoContext = createContext(null);

const EMPTY = {
  src: null,
  poster: null,
  meta: null,        // { author, text, postId } — shown in the mini player
  currentTime: 0,
  muted: false,
  volume: 1,
  isDetached: false,
};

export const GlobalVideoProvider = ({ children }) => {
  const [video, setVideo] = useState(EMPTY);

  // Source the viewer dismissed. The inline player checks this so a cancel
  // isn't undone by the same scroll position re-triggering a detach.
  const dismissedRef = useRef(null);

  // The mini player writes here on every timeupdate instead of into state —
  // 4 renders a second across the whole app is not worth a progress bar.
  const liveTimeRef = useRef(0);

  /** Inline → floating. Called when a playing video leaves the viewport. */
  const detach = useCallback((payload) => {
    if (!payload?.src || dismissedRef.current === payload.src) return;
    liveTimeRef.current = payload.currentTime || 0;
    setVideo({ ...EMPTY, ...payload, isDetached: true });
  }, []);

  /** Floating → inline. Returns the second to resume from, or null. */
  const attach = useCallback((src) => {
    let resumeAt = null;
    setVideo((prev) => {
      if (!prev.isDetached || prev.src !== src) return prev;
      resumeAt = liveTimeRef.current || prev.currentTime || 0;
      return EMPTY;
    });
    return resumeAt;
  }, []);

  /** Cancel button on the mini player. */
  const stop = useCallback(() => {
    setVideo((prev) => {
      if (prev.src) dismissedRef.current = prev.src;
      return EMPTY;
    });
    liveTimeRef.current = 0;
  }, []);

  /** Forget the dismissal, so this src may float again (new play, new post). */
  const allow = useCallback((src) => {
    if (dismissedRef.current === src) dismissedRef.current = null;
  }, []);

  const update = useCallback((patch) => {
    setVideo((prev) => ({ ...prev, ...patch }));
  }, []);

  const value = useMemo(
    () => ({
      video,
      liveTimeRef,
      detach,
      attach,
      stop,
      allow,
      update,
      isDismissed: (src) => dismissedRef.current === src,
    }),
    [video, detach, attach, stop, allow, update]
  );

  return (
    <GlobalVideoContext.Provider value={value}>
      {children}
    </GlobalVideoContext.Provider>
  );
};

export const useGlobalVideo = () => {
  const ctx = useContext(GlobalVideoContext);
  if (!ctx) throw new Error("useGlobalVideo must be used inside GlobalVideoProvider");
  return ctx;
};
