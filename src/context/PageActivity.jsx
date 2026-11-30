// PageActivity — tells a page whether it's the one on screen.
//
// The main pages are kept alive in the background (see KeepAliveOutlet), like
// tabs in X or Instagram: leaving and coming back shows exactly what you left.
// A hidden page uses this to pause work that only makes sense on screen.
// Persistent playback is owned by its global context instead.
import { createContext, useContext, useEffect, useRef } from "react";

export const PageActiveContext = createContext(true);

/** true while this page is on screen (always true for pages that aren't kept alive). */
export const usePageActive = () => useContext(PageActiveContext);

/**
 * Runs `onShow` each time the page comes back on screen (not on first mount)
 * and `onHide` each time it's hidden.
 */
export function usePageVisibility({ onShow, onHide } = {}) {
  const active = usePageActive();
  const first = useRef(true);
  const cb = useRef({ onShow, onHide });
  cb.current = { onShow, onHide };
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (active) cb.current.onShow?.();
    else cb.current.onHide?.();
  }, [active]);
  return active;
}
