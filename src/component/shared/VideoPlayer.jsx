import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import "./videoplayer.css";
import {
  BsPlayFill,
  BsPauseFill,
  BsFillVolumeMuteFill,
  BsFillVolumeUpFill,
  BsFillVolumeDownFill,
} from "react-icons/bs";
import { MdFullscreen, MdFullscreenExit, MdPictureInPictureAlt } from "react-icons/md";
import { RotateCcw, RotateCw, Settings2 } from "lucide-react";
import { videoManager, videoState } from "../../utils/videoManager";
import { useGlobalVideo } from "../../context/GlobalVideoContext";

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];
const HIDE_AFTER = 2800;

const fmt = (s) => {
  if (s == null || !isFinite(s)) return "0:00";
  const total = Math.max(0, Math.floor(s));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = String(total % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
};

/**
 * Inline video player.
 *
 * Props
 *  - src, poster
 *  - maxHeight         CSS cap on the painted height
 *  - autoPlayOnView    play when half-visible (default true)
 *  - allowPip          when it scrolls out mid-playback, hand off to the
 *                      floating mini player instead of just stopping.
 *                      Off by default: inside a modal or story there is
 *                      nothing to scroll away from.
 *  - pipMeta           { author, text, postId } shown in the mini player
 *  - onEnded, sectionId
 */
const VideoPlayer = forwardRef(function VideoPlayer(
  {
    src,
    poster,
    maxHeight = "480px",
    autoPlayOnView = true,
    allowPip = false,
    pipMeta = null,
    onEnded,
    sectionId = "default",
    className = "",
  },
  ref
) {
  const { video: pip, detach, attach, allow, isDismissed } = useGlobalVideo();

  const containerRef = useRef(null);
  const videoRef = useRef(null);
  const hideTimerRef = useRef(null);
  const tapRef = useRef({ time: 0, side: null });

  useImperativeHandle(ref, () => ({ videoRef }), []);

  const [playing, setPlaying] = useState(false);
  const [duration, setDuration] = useState(0);
  const [current, setCurrent] = useState(0);
  const [buffered, setBuffered] = useState(0);
  const [muted, setMuted] = useState(true);
  const [volume, setVolume] = useState(0.8);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [userPaused, setUserPaused] = useState(false);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [menuOpen, setMenuOpen] = useState(false);
  const [seekHint, setSeekHint] = useState(null); // 'back' | 'forward'
  const [portrait, setPortrait] = useState(false);

  // Mirrors for the IntersectionObserver, which must not re-subscribe on
  // every tick of playback.
  const playingRef = useRef(false);
  const userPausedRef = useRef(false);
  useEffect(() => { playingRef.current = playing; }, [playing]);
  useEffect(() => { userPausedRef.current = userPaused; }, [userPaused]);

  // This player is the one currently floating — don't paint or play here.
  const handedOff = allowPip && pip.isDetached && pip.src === src;

  const resetHideTimer = useCallback(() => {
    setShowControls(true);
    clearTimeout(hideTimerRef.current);
    hideTimerRef.current = setTimeout(() => setShowControls(false), HIDE_AFTER);
  }, []);

  useEffect(() => () => clearTimeout(hideTimerRef.current), []);

  /* ── Media element events ──────────────────────────────────────── */
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;

    const onLoaded = () => {
      setDuration(vid.duration || 0);
      setCurrent(vid.currentTime || 0);
      setLoading(false);
      if (vid.videoWidth && vid.videoHeight) {
        setPortrait(vid.videoHeight > vid.videoWidth * 1.1);
      }
    };
    const onTime = () => {
      setCurrent(vid.currentTime || 0);
      const b = vid.buffered;
      if (b?.length) {
        try { setBuffered(b.end(b.length - 1)); } catch { /* not seekable yet */ }
      }
    };
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    const onWaiting = () => setLoading(true);
    const onCanPlay = () => { setLoading(false); setFailed(false); };
    const onPlaying = () => setLoading(false);
    const onError = () => { setLoading(false); setFailed(true); };
    const onEndedEvt = () => {
      setPlaying(false);
      if (typeof onEnded === "function") onEnded();
    };

    vid.addEventListener("loadedmetadata", onLoaded);
    vid.addEventListener("timeupdate", onTime);
    vid.addEventListener("progress", onTime);
    vid.addEventListener("play", onPlay);
    vid.addEventListener("pause", onPause);
    vid.addEventListener("waiting", onWaiting);
    vid.addEventListener("canplay", onCanPlay);
    vid.addEventListener("playing", onPlaying);
    vid.addEventListener("error", onError);
    vid.addEventListener("ended", onEndedEvt);

    return () => {
      vid.removeEventListener("loadedmetadata", onLoaded);
      vid.removeEventListener("timeupdate", onTime);
      vid.removeEventListener("progress", onTime);
      vid.removeEventListener("play", onPlay);
      vid.removeEventListener("pause", onPause);
      vid.removeEventListener("waiting", onWaiting);
      vid.removeEventListener("canplay", onCanPlay);
      vid.removeEventListener("playing", onPlaying);
      vid.removeEventListener("error", onError);
      vid.removeEventListener("ended", onEndedEvt);
    };
  }, [onEnded]);

  /* ── Only one video in the app makes sound at a time ───────────── */
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    const onOther = (e) => {
      if (e.detail === vid) return;
      vid.pause();
      vid.muted = true;
      setMuted(true);
    };
    videoManager.addEventListener("video-play", onOther);
    return () => videoManager.removeEventListener("video-play", onOther);
  }, []);

  /* ── Reload when the source changes ────────────────────────────── */
  const prevSrcRef = useRef(null);
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    if (prevSrcRef.current !== null && prevSrcRef.current !== src) {
      setLoading(true);
      setFailed(false);
      setCurrent(0);
      vid.load();
    }
    prevSrcRef.current = src;
  }, [src]);

  /* ── Volume / mute / speed pushed to the element ───────────────── */
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    vid.volume = volume;
    vid.muted = muted;
  }, [volume, muted]);

  useEffect(() => {
    const vid = videoRef.current;
    if (vid) vid.playbackRate = speed;
  }, [speed]);

  /* ── Viewport: autoplay, pause, and the hand-off to the mini player ──
     One observer owns all three so they can't race each other. */
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        const vid = videoRef.current;
        if (!vid) return;
        const visible = entry.isIntersecting && entry.intersectionRatio >= 0.5;

        if (visible) {
          // Scrolled back to the post the mini player is holding: take over.
          const resumeAt = allowPip ? attach(src) : null;
          if (resumeAt != null) {
            vid.currentTime = resumeAt;
            vid.play().catch(() => {});
            return;
          }
          if (!autoPlayOnView || userPausedRef.current) return;

          videoState.activeVideo = vid;
          videoManager.dispatchEvent(new CustomEvent("video-play", { detail: vid }));
          vid.muted = !videoState.userHasUnmuted;
          if (videoState.userHasUnmuted) vid.volume = volume || 0.8;
          if (vid.paused) vid.play().catch(() => {});
          return;
        }

        // Left the viewport.
        if (videoState.activeVideo === vid) videoState.activeVideo = null;

        if (allowPip && playingRef.current && !isDismissed(src)) {
          // Keep it playing in the corner rather than cutting it off.
          detach({
            src,
            poster,
            meta: pipMeta,
            currentTime: vid.currentTime,
            muted: vid.muted,
            volume: vid.volume,
          });
        }
        vid.pause();
      },
      { threshold: [0, 0.5] }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [allowPip, autoPlayOnView, src, poster, pipMeta, attach, detach, isDismissed, volume]);

  /* ── Keyboard, while the pointer is over this player ───────────── */
  useEffect(() => {
    const onKey = (e) => {
      const vid = videoRef.current;
      const container = containerRef.current;
      if (!vid || !container) return;
      const engaged = container.matches(":hover") || container.contains(document.activeElement);
      if (!engaged) return;
      if (["INPUT", "TEXTAREA"].includes(document.activeElement?.tagName)) return;

      switch (e.key) {
        case " ":
        case "k":
        case "K":
          e.preventDefault();
          togglePlay();
          break;
        case "f":
        case "F":
          toggleFullscreen();
          break;
        case "ArrowRight":
          e.preventDefault();
          nudge(5);
          break;
        case "ArrowLeft":
          e.preventDefault();
          nudge(-5);
          break;
        case "ArrowUp":
          e.preventDefault();
          changeVolume(Math.min(1, volume + 0.1));
          break;
        case "ArrowDown":
          e.preventDefault();
          changeVolume(Math.max(0, volume - 0.1));
          break;
        case "m":
        case "M":
          toggleMute();
          break;
        default:
          break;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  /* ── Fullscreen ────────────────────────────────────────────────── */
  useEffect(() => {
    const sync = () =>
      setIsFullscreen(!!(document.fullscreenElement || document.webkitFullscreenElement));
    document.addEventListener("fullscreenchange", sync);
    document.addEventListener("webkitfullscreenchange", sync);
    return () => {
      document.removeEventListener("fullscreenchange", sync);
      document.removeEventListener("webkitfullscreenchange", sync);
    };
  }, []);

  function toggleFullscreen(e) {
    e?.stopPropagation?.();
    const el = containerRef.current;
    if (!el) return;
    if (document.fullscreenElement || document.webkitFullscreenElement) {
      (document.exitFullscreen || document.webkitExitFullscreen)?.call(document);
    } else {
      (el.requestFullscreen || el.webkitRequestFullscreen)?.call(el);
    }
  }

  /* ── Controls ──────────────────────────────────────────────────── */
  const togglePlay = useCallback(() => {
    const vid = videoRef.current;
    if (!vid) return;
    if (vid.paused) {
      allow(src); // a deliberate play re-earns the right to float
      videoState.activeVideo = vid;
      videoManager.dispatchEvent(new CustomEvent("video-play", { detail: vid }));
      vid.play().catch(() => {});
      setUserPaused(false);
    } else {
      vid.pause();
      setUserPaused(true);
    }
    resetHideTimer();
  }, [allow, src, resetHideTimer]);

  const toggleMute = useCallback(() => {
    const vid = videoRef.current;
    if (!vid) return;
    const next = !muted;
    setMuted(next);
    vid.muted = next;
    if (!next) {
      videoState.userHasUnmuted = true;
      videoState.activeVideo = vid;
      videoManager.dispatchEvent(new CustomEvent("video-play", { detail: vid }));
      if (volume === 0) { setVolume(0.8); vid.volume = 0.8; }
      vid.play().catch(() => {});
    }
    resetHideTimer();
  }, [muted, volume, resetHideTimer]);

  const changeVolume = useCallback((val) => {
    const vid = videoRef.current;
    setVolume(val);
    setMuted(val === 0);
    if (vid) {
      vid.volume = val;
      vid.muted = val === 0;
      if (val > 0) videoState.userHasUnmuted = true;
    }
    resetHideTimer();
  }, [resetHideTimer]);

  const nudge = useCallback((delta) => {
    const vid = videoRef.current;
    if (!vid) return;
    vid.currentTime = Math.min(Math.max(0, vid.currentTime + delta), vid.duration || Infinity);
    setCurrent(vid.currentTime);
    setSeekHint(delta > 0 ? "forward" : "back");
    setTimeout(() => setSeekHint(null), 420);
    resetHideTimer();
  }, [resetHideTimer]);

  function handleSeek(e) {
    e.stopPropagation();
    const vid = videoRef.current;
    if (!vid) return;
    const t = parseFloat(e.target.value);
    vid.currentTime = t;
    setCurrent(t);
    resetHideTimer();
  }

  /** Tap the left/right third twice to skip, like YouTube on mobile. */
  function handleSurfaceClick(e) {
    e.stopPropagation();
    const el = containerRef.current;
    if (!el) return togglePlay();
    const rect = el.getBoundingClientRect();
    const x = (e.clientX ?? rect.left + rect.width / 2) - rect.left;
    const side = x < rect.width / 3 ? "back" : x > (rect.width * 2) / 3 ? "forward" : "mid";
    const now = Date.now();
    const isDouble = now - tapRef.current.time < 320 && tapRef.current.side === side;
    tapRef.current = { time: now, side };

    if (isDouble && side !== "mid") {
      nudge(side === "forward" ? 10 : -10);
      return;
    }
    if (side === "mid") togglePlay();
    else resetHideTimer();
  }

  async function openNativePip(e) {
    e?.stopPropagation?.();
    const vid = videoRef.current;
    if (!vid?.requestPictureInPicture) return;
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else await vid.requestPictureInPicture();
    } catch { /* blocked by the browser; the floating player still works */ }
  }

  const playedPct = duration ? (current / duration) * 100 : 0;
  const bufferedPct = duration ? Math.min(100, (buffered / duration) * 100) : 0;
  const VolumeIcon = muted || volume === 0
    ? BsFillVolumeMuteFill
    : volume < 0.5 ? BsFillVolumeDownFill : BsFillVolumeUpFill;

  const containerStyle = useMemo(() => ({
    maxHeight: typeof maxHeight === "number" ? `${maxHeight}px` : maxHeight,
    "--vp-primary": "var(--primary)",
    "--vp-played": `${playedPct}%`,
    "--vp-buffered": `${bufferedPct}%`,
  }), [maxHeight, playedPct, bufferedPct]);

  return (
    <div
      ref={containerRef}
      className={`vp-container ${portrait ? "is-portrait" : ""} ${handedOff ? "is-handed-off" : ""} ${className}`}
      data-section={sectionId}
      style={containerStyle}
      onClick={(e) => e.stopPropagation()}
      onMouseMove={resetHideTimer}
      onMouseLeave={() => playing && setShowControls(false)}
      onTouchStart={resetHideTimer}
      tabIndex={-1}
    >
      <video
        ref={videoRef}
        src={src}
        poster={poster || undefined}
        className="vp-video"
        playsInline
        preload="metadata"
        muted={muted}
        controlsList="nodownload"
        disablePictureInPicture={false}
        onClick={handleSurfaceClick}
        onContextMenu={(e) => e.preventDefault()}
        draggable={false}
      />

      {/* Playing in the corner — say so instead of showing a dead frame. */}
      {handedOff && (
        <div className="vp-handoff">
          <MdPictureInPictureAlt size={26} />
          <span>Playing in the mini player</span>
        </div>
      )}

      {loading && !failed && !handedOff && (
        <div className="vp-loading-overlay"><div className="vp-spinner" /></div>
      )}

      {failed && (
        <div className="vp-error">
          <p>This video couldn’t be loaded.</p>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setFailed(false);
              setLoading(true);
              videoRef.current?.load();
            }}
          >
            Try again
          </button>
        </div>
      )}

      {/* Double-tap skip feedback */}
      {seekHint && (
        <div className={`vp-seek-hint vp-seek-hint--${seekHint}`}>
          {seekHint === "back" ? <RotateCcw size={22} /> : <RotateCw size={22} />}
          <span>10s</span>
        </div>
      )}

      {!playing && !loading && !failed && !handedOff && (
        <button className="vp-center-btn" onClick={handleSurfaceClick} aria-label="Play">
          <BsPlayFill className="vp-center-icon" />
        </button>
      )}

      <div className={`vp-controls ${showControls || !playing ? "visible" : "hidden"}`}>
        <div className="vp-scrub">
          <div className="vp-scrub-track" aria-hidden="true">
            <div className="vp-scrub-buffered" style={{ width: `${bufferedPct}%` }} />
            <div className="vp-scrub-played" style={{ width: `${playedPct}%` }} />
          </div>
          <input
            type="range"
            min={0}
            max={duration || 0}
            step="0.05"
            value={current}
            onChange={handleSeek}
            onMouseDown={(e) => e.stopPropagation()}
            className="vp-range"
            aria-label="Seek"
          />
        </div>

        <div className="vp-bottom">
          <div className="vp-left">
            <button className="vp-btn" onClick={(e) => { e.stopPropagation(); togglePlay(); }}
                    aria-label={playing ? "Pause" : "Play"}>
              {playing ? <BsPauseFill className="vp-icon" /> : <BsPlayFill className="vp-icon" />}
            </button>

            <div className="vp-volume-container">
              <button className="vp-btn" onClick={(e) => { e.stopPropagation(); toggleMute(); }}
                      aria-label={muted ? "Unmute" : "Mute"}>
                <VolumeIcon className="vp-icon" />
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={muted ? 0 : volume}
                onChange={(e) => changeVolume(parseFloat(e.target.value))}
                onClick={(e) => e.stopPropagation()}
                className="vp-volume"
                style={{ "--vol": `${(muted ? 0 : volume) * 100}%` }}
                aria-label="Volume"
              />
            </div>

            <div className="vp-time">
              <span>{fmt(current)}</span>
              <span className="vp-time-sep">/</span>
              <span className="vp-time-total">{fmt(duration)}</span>
            </div>
          </div>

          <div className="vp-right">
            <div className="vp-menu-wrap">
              <button
                className={`vp-btn ${menuOpen ? "is-on" : ""}`}
                onClick={(e) => { e.stopPropagation(); setMenuOpen((v) => !v); resetHideTimer(); }}
                aria-label="Playback speed"
                aria-expanded={menuOpen}
              >
                <Settings2 size={17} />
              </button>
              {menuOpen && (
                <div className="vp-menu" onClick={(e) => e.stopPropagation()}>
                  <p className="vp-menu-title">Speed</p>
                  {SPEEDS.map((s) => (
                    <button
                      key={s}
                      className={`vp-menu-item ${speed === s ? "is-active" : ""}`}
                      onClick={() => { setSpeed(s); setMenuOpen(false); }}
                    >
                      {s === 1 ? "Normal" : `${s}×`}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {typeof document !== "undefined" && document.pictureInPictureEnabled && (
              <button className="vp-btn" onClick={openNativePip} aria-label="Picture in picture">
                <MdPictureInPictureAlt className="vp-icon" />
              </button>
            )}

            <button className="vp-btn" onClick={toggleFullscreen}
                    aria-label={isFullscreen ? "Exit fullscreen" : "Fullscreen"}>
              {isFullscreen
                ? <MdFullscreenExit className="vp-icon vp-icon-lg" />
                : <MdFullscreen className="vp-icon vp-icon-lg" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
});

export default VideoPlayer;
