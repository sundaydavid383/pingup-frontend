import { useEffect } from "react";

// Parallax for illustration panels.
//
// Writes two CSS variables on the element, --px and --py, each between -1 and 1:
//   - from the mouse / touchpad / a sideways swipe over the panel, and
//   - from tilting the device (phones, tablets, 2-in-1 laptops with a motion sensor).
// The CSS turns them into movement (see .plx-scene / .plx in landing.css).
//
// The values follow their target through a damped spring, so the illustration
// glides and settles with a small, natural overshoot instead of snapping.

const STIFFNESS = 0.06; // how strongly it is pulled toward the target
const DAMPING = 0.86; // how quickly the swing dies out (lower = calmer)
const TILT_RANGE_DEG = 15; // tilting this far from the neutral hold = full movement
// "Neutral" slowly follows the way the device is being held, so a new resting
// position stops counting as a tilt. Time-based and slow: a deliberate tilt
// stays visible; the drift only absorbs it over ~half a minute.
const RECENTER_SECONDS = 25;
// Inside this share of the reach the drawing follows the pointer fully; from
// there to the edge the effect fades to nothing, so leaving the zone is smooth.
const FULL_STRENGTH_SHARE = 0.75;

const clamp = (v) => Math.max(-1, Math.min(1, v));

/** Centre of the panel and how far from it the pointer still has an effect. */
function zone(el, reach) {
  const r = el.getBoundingClientRect();
  return {
    cx: r.left + r.width / 2,
    cy: r.top + r.height / 2,
    // 'element': a circle a little larger than the panel itself.
    radius: typeof reach === "number" ? reach : (Math.max(r.width, r.height) / 2) * 1.15,
  };
}

/**
 * @param {{ current: HTMLElement | null }} ref  the panel element
 * @param {{ reach?: 'element' | number }} [options]
 *   reach — how far from the panel's centre the pointer still moves it
 *   ('element' = just beyond the panel's edge; number = pixels). Tilt is unaffected.
 */
export default function useParallax(ref, { reach = "element" } = {}) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const pos = { x: 0, y: 0 };
    const vel = { x: 0, y: 0 };
    let pointer = null; // set while a pointer is within reach
    let tilt = { x: 0, y: 0 };
    let neutral = null;
    let resting = null; // the previous reading
    let lastTiltAt = 0;
    let hasRelativeTilt = false;
    let frame = 0;

    function step() {
      // pointer and tilt add up, so tilting still works while the mouse rests on the art
      const target = {
        x: clamp((pointer?.x ?? 0) + tilt.x),
        y: clamp((pointer?.y ?? 0) + tilt.y),
      };
      vel.x = (vel.x + (target.x - pos.x) * STIFFNESS) * DAMPING;
      vel.y = (vel.y + (target.y - pos.y) * STIFFNESS) * DAMPING;
      pos.x += vel.x;
      pos.y += vel.y;
      el.style.setProperty("--px", pos.x.toFixed(4));
      el.style.setProperty("--py", pos.y.toFixed(4));

      const settled =
        Math.abs(target.x - pos.x) < 0.0005 && Math.abs(target.y - pos.y) < 0.0005 &&
        Math.abs(vel.x) < 0.0005 && Math.abs(vel.y) < 0.0005;
      frame = settled ? 0 : requestAnimationFrame(step);
    }
    const run = () => { if (!frame) frame = requestAnimationFrame(step); };

    // Pointer: the illustration moves toward the pointer while it is within
    // reach of the panel's centre, fading out toward the edge of that reach.
    function onPointerMove(e) {
      const { cx, cy, radius } = zone(el, reach);
      const dx = e.clientX - cx;
      const dy = e.clientY - cy;
      const distance = Math.hypot(dx, dy) / radius; // 0 at the centre, 1 at the edge
      if (radius <= 0 || distance >= 1) {
        if (pointer) { pointer = null; run(); }
        return;
      }
      const full = radius * FULL_STRENGTH_SHARE;
      const fade = distance <= FULL_STRENGTH_SHARE ? 1 : (1 - distance) / (1 - FULL_STRENGTH_SHARE);
      pointer = { x: clamp(dx / full) * fade, y: clamp(dy / full) * fade };
      run();
    }
    function onPointerLeave() {
      pointer = null; // spring back (to the device tilt, or to centre)
      run();
    }

    // Device tilt: left/right and forward/back, corrected for screen rotation.
    function onOrientation(e) {
      if (e.beta == null || e.gamma == null) return;
      // prefer the relative event; the absolute one is only a fallback
      if (e.type === "deviceorientation") hasRelativeTilt = true;
      else if (hasRelativeTilt) return;
      const angle = screen.orientation?.angle ?? window.orientation ?? 0;
      let lr = e.gamma;
      let fb = e.beta;
      if (angle === 90) { lr = e.beta; fb = -e.gamma; }
      else if (angle === 270 || angle === -90) { lr = -e.beta; fb = e.gamma; }
      else if (angle === 180) { lr = -e.gamma; fb = -e.beta; }

      // The way the device is held when the page opens counts as "level", and
      // that level slowly follows the user if they settle into a new position.
      // Between two events the device sat at the PREVIOUS angle, so level drifts
      // toward that one, never toward the new reading.
      const now = performance.now();
      if (!neutral || !resting) neutral = { lr, fb };
      else {
        const follow = 1 - Math.exp(-(now - lastTiltAt) / 1000 / RECENTER_SECONDS);
        neutral.lr += (resting.lr - neutral.lr) * follow;
        neutral.fb += (resting.fb - neutral.fb) * follow;
      }
      resting = { lr, fb };
      lastTiltAt = now;

      tilt = { x: clamp((lr - neutral.lr) / TILT_RANGE_DEG), y: clamp((fb - neutral.fb) / TILT_RANGE_DEG) };
      run();
    }

    let listeningToTilt = false;
    function listenToTilt() {
      if (listeningToTilt) return;
      listeningToTilt = true;
      window.addEventListener("deviceorientation", onOrientation);
      window.addEventListener("deviceorientationabsolute", onOrientation);
    }

    // iPhones/iPads only share motion data after a permission request made from
    // a tap. Listen straight away (harmless if nothing comes), ask straight away,
    // and if that's refused for lack of a tap, ask again on the next tap on the art.
    let disposed = false;
    const permission = window.DeviceOrientationEvent?.requestPermission;
    function askForTilt() {
      permission?.call(window.DeviceOrientationEvent).catch(() => { /* declined: pointer still works */ });
    }
    if ("DeviceOrientationEvent" in window) listenToTilt();
    if (typeof permission === "function") {
      permission.call(window.DeviceOrientationEvent)
        .then((state) => { if (state !== "granted" && !disposed) el.addEventListener("pointerup", askForTilt, { once: true }); })
        .catch(() => { if (!disposed) el.addEventListener("pointerup", askForTilt, { once: true }); });
    }

    // Listen on the window so the art reacts as the pointer approaches it, not
    // only once it is on top of it.
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onPointerLeave);
    window.addEventListener("pointercancel", onPointerLeave);

    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onPointerMove);
      document.documentElement.removeEventListener("pointerleave", onPointerLeave);
      window.removeEventListener("pointercancel", onPointerLeave);
      el.removeEventListener("pointerup", askForTilt);
      window.removeEventListener("deviceorientation", onOrientation);
      window.removeEventListener("deviceorientationabsolute", onOrientation);
    };
  }, [ref, reach]);
}
