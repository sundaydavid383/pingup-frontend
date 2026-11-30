import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { X, Maximize2, Play, Pause, Volume2, VolumeX, GripHorizontal } from "lucide-react";
import { useGlobalVideo } from "../../context/GlobalVideoContext";
import { useExclusiveOverlay } from "../../context/OverlayContext";
import { MOBILE_MAX } from "../../constants/breakpoints";
import "./globalvideomodal.css";

const MAX_W = 300;
const MARGIN = 12;

/** Card width for the current viewport, and the height that follows from it
 *  (16:9 frame + progress line + control strip). A fixed 300px overflowed a
 *  320px phone once the margins were counted. */
function cardSize() {
  const vw = typeof window === "undefined" ? MAX_W : window.innerWidth;
  const width = Math.max(200, Math.min(MAX_W, vw - MARGIN * 2));
  return { width, height: Math.round(width * 0.5625) + 44 };
}

/**
 * The mini player. Owns playback whenever a video has been scrolled out of
 * view mid-play, so sound keeps going while the viewer reads on. Drag it
 * anywhere, tap the frame to go back to the post, or cancel to stop.
 */
export default function GlobalVideoModal() {
  const { video, liveTimeRef, stop, update } = useGlobalVideo();
  const navigate = useNavigate();

  const videoRef = useRef(null);
  const dragRef = useRef({ active: false, dx: 0, dy: 0, moved: false });

  const [pos, setPos] = useState(null); // null → bottom-right default
  const [playing, setPlaying] = useState(true);
  const [muted, setMuted] = useState(false);
  const [progress, setProgress] = useState(0);

  // Only one docked player at a time, and none while a call or a dialog is up.
  // Being displaced stops playback rather than leaving audio running from a
  // card nobody can see.
  const visible = useExclusiveOverlay(
    "video-pip",
    !!video.src && video.isDetached,
    stop,
    "dock"
  );

  /* Default position: above the mobile nav, clear of the right edge. */
  useEffect(() => {
    if (!visible || pos) return;
    const { width, height } = cardSize();
    // Clear the bottom nav, which shows at MOBILE_MAX and below.
    const bottomGap = window.innerWidth <= MOBILE_MAX ? 84 : MARGIN;
    setPos({
      x: Math.max(MARGIN, window.innerWidth - width - MARGIN),
      y: Math.max(MARGIN, window.innerHeight - height - bottomGap),
    });
  }, [visible, pos]);

  useEffect(() => { if (!visible) setPos(null); }, [visible]);

  /* Pick up exactly where playback left off.
     `liveTimeRef` is the running clock, so this also covers being remounted
     after a dialog or a call took the screen — without it, coming back would
     jump to the second the video first detached. */
  useEffect(() => {
    if (!visible) return;
    const el = videoRef.current;
    if (!el) return;
    const start = liveTimeRef.current || video.currentTime || 0;
    const seekAndPlay = () => {
      if (Math.abs(el.currentTime - start) > 0.35) el.currentTime = start;
      el.muted = !!video.muted;
      el.volume = video.volume ?? 1;
      setMuted(!!video.muted);
      el.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
    };
    if (el.readyState >= 1) seekAndPlay();
    else el.addEventListener("loadedmetadata", seekAndPlay, { once: true });
    return () => el.removeEventListener("loadedmetadata", seekAndPlay);
    // Deliberately keyed to the source alone: this effect seeks to wherever
    // the inline player stopped. Re-running it when currentTime/muted/volume
    // change would yank playback back to that first position.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, video.src]);

  /* Report the clock back into the ref (not state) so handing control back
     to the inline player resumes on the right second without re-rendering
     the whole app four times a second. */
  useEffect(() => {
    const el = videoRef.current;
    if (!el || !visible) return;
    const onTime = () => {
      liveTimeRef.current = el.currentTime;
      setProgress(el.duration ? (el.currentTime / el.duration) * 100 : 0);
    };
    const onEnd = () => setPlaying(false);
    el.addEventListener("timeupdate", onTime);
    el.addEventListener("ended", onEnd);
    return () => {
      el.removeEventListener("timeupdate", onTime);
      el.removeEventListener("ended", onEnd);
    };
  }, [visible, liveTimeRef]);

  /* ── Drag, pointer events so mouse and touch share one path ────── */
  const clamp = useCallback((x, y) => {
    const { width, height } = cardSize();
    return {
      x: Math.min(Math.max(MARGIN, x), Math.max(MARGIN, window.innerWidth - width - MARGIN)),
      y: Math.min(Math.max(MARGIN, y), Math.max(MARGIN, window.innerHeight - height - MARGIN)),
    };
  }, []);

  const onPointerDown = (e) => {
    if (e.target.closest("button, input")) return;
    const start = pos || { x: 0, y: 0 };
    dragRef.current = {
      active: true,
      dx: e.clientX - start.x,
      dy: e.clientY - start.y,
      moved: false,
    };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const onPointerMove = (e) => {
    const d = dragRef.current;
    if (!d.active) return;
    d.moved = true;
    setPos(clamp(e.clientX - d.dx, e.clientY - d.dy));
  };

  const onPointerUp = () => { dragRef.current.active = false; };

  /* Keep it on screen when the window resizes or rotates. */
  useEffect(() => {
    if (!visible) return;
    const onResize = () => setPos((p) => (p ? clamp(p.x, p.y) : p));
    window.addEventListener("resize", onResize);
    window.addEventListener("orientationchange", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("orientationchange", onResize);
    };
  }, [visible, clamp]);

  /* Escape cancels, same as the close button. */
  useEffect(() => {
    if (!visible) return;
    const onKey = (e) => { if (e.key === "Escape") stop(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [visible, stop]);

  if (!visible || !pos) return null;

  const toggle = (e) => {
    e.stopPropagation();
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) el.play().then(() => setPlaying(true)).catch(() => {});
    else { el.pause(); setPlaying(false); }
  };

  const toggleMute = (e) => {
    e.stopPropagation();
    const el = videoRef.current;
    if (!el) return;
    el.muted = !el.muted;
    setMuted(el.muted);
    update({ muted: el.muted });
  };

  /** Jump back to the post. The inline player reclaims the clock on sight. */
  const expand = (e) => {
    e.stopPropagation();
    if (dragRef.current.moved) return;
    if (video.meta?.postId) navigate(`/post/${video.meta.postId}`);
  };

  const author = video.meta?.author;

  return createPortal(
    <div
      className="gvp"
      style={{ left: pos.x, top: pos.y, width: cardSize().width }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      role="dialog"
      aria-label="Mini video player"
    >
      <div className="gvp-grip" aria-hidden="true"><GripHorizontal size={14} /></div>

      <button className="gvp-close" onClick={(e) => { e.stopPropagation(); stop(); }}
              aria-label="Stop and close mini player" title="Close">
        <X size={14} />
      </button>

      <div className="gvp-frame" onClick={expand}>
        <video
          ref={videoRef}
          src={video.src}
          poster={video.poster || undefined}
          playsInline
          preload="auto"
          className="gvp-video"
        />
        {!playing && (
          <span className="gvp-paused-badge"><Play size={18} /></span>
        )}
      </div>

      <div className="gvp-bar" style={{ "--gvp-progress": `${progress}%` }}>
        <span className="gvp-bar-fill" />
      </div>

      <div className="gvp-controls">
        <button className="gvp-btn" onClick={toggle} aria-label={playing ? "Pause" : "Play"}>
          {playing ? <Pause size={15} /> : <Play size={15} />}
        </button>
        <button className="gvp-btn" onClick={toggleMute} aria-label={muted ? "Unmute" : "Mute"}>
          {muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
        </button>

        <p className="gvp-label" title={author ? `${author} · ${video.meta?.text || ""}` : "Now playing"}>
          {author ? <><strong>{author}</strong>{video.meta?.text ? ` · ${video.meta.text}` : ""}</> : "Now playing"}
        </p>

        {video.meta?.postId && (
          <button className="gvp-btn" onClick={expand} aria-label="Open the post" title="Open the post">
            <Maximize2 size={14} />
          </button>
        )}
      </div>
    </div>,
    document.body
  );
}
