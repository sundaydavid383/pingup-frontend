import { useRef, useState, useEffect, useCallback, useMemo } from "react";
import { Play, Pause } from "lucide-react";
import { waveformFor } from "../../utils/waveform";
import { claimAudio, onAudioClaim } from "../../utils/audioFocus";
import "./audiomessage.css";

/**
 * The audio player used in chat bubbles and in composer previews.
 *
 * It owns its own <audio> element rather than the shared feed player, because
 * it also has to play local blob URLs that aren't posts. Everything visual
 * comes from the theme tokens, and the markup matches the feed's voice-note
 * card so audio looks the same wherever it appears.
 *
 * Two things that were wrong before:
 *  - every colour was hard-coded (#3B82F6, #F3F4F6, #D1D5DB), so the player
 *    ignored the theme and was nearly invisible in dark mode;
 *  - it injected a <style> block with a *global* `input[type="range"]`
 *    selector, which restyled the thumb of every slider in the app —
 *    the video scrubber and volume included — once per instance.
 */
const AudioMessage = ({ msg, backgroundImage = null, barColor, compact = false }) => {
  const audioRef = useRef(null);
  const barsRef = useRef(null);
  const draggingRef = useRef(false);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [audioReady, setAudioReady] = useState(false);

  const src = msg?.media_url || "";
  const bars = useMemo(() => waveformFor(src, compact ? 26 : 34), [src, compact]);

  const formatTime = (sec) => {
    if (!sec || !isFinite(sec) || sec <= 0) return "0:00";
    const mins = Math.floor(sec / 60);
    const secs = Math.floor(sec % 60);
    return `${mins}:${secs < 10 ? "0" : ""}${secs}`;
  };

  const progressPercent = duration && audioReady ? (currentTime / duration) * 100 : 0;

  /**
   * Browsers (Chrome especially) report duration=Infinity for MediaRecorder
   * blobs, because no duration metadata is written into the stream. Seeking
   * far past the end makes the browser clamp to the real end and fire
   * durationchange with a finite value.
   */
  const fixInfinityDuration = useCallback((audio) => {
    if (!audio) return;
    if (isFinite(audio.duration) && audio.duration > 0) {
      setDuration(audio.duration);
      setAudioReady(true);
      return;
    }
    const onDurationChange = () => {
      if (isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
        setAudioReady(true);
        audio.currentTime = 0;
        audio.removeEventListener("durationchange", onDurationChange);
      }
    };
    audio.addEventListener("durationchange", onDurationChange);
    audio.currentTime = 1e9;
  }, []);

  const settle = useCallback((audio) => {
    if (!audio) return;
    if (isFinite(audio.duration) && audio.duration > 0) {
      setDuration(audio.duration);
      setAudioReady(true);
    } else {
      fixInfinityDuration(audio);
    }
  }, [fixInfinityDuration]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const onLoaded = () => settle(audio);
    const onCanPlay = () => { if (!audioReady) settle(audio); };
    const onTime = () => {
      setCurrentTime(audio.currentTime);
      if (!audioReady && isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
        setAudioReady(true);
      }
    };
    const onWaiting = () => setIsLoading(true);
    const onPlaying = () => { setIsLoading(false); setIsPlaying(true); };
    const onPause = () => setIsPlaying(false);
    const onEnded = () => { setIsPlaying(false); setCurrentTime(0); };
    const onError = () => { setIsLoading(false); setIsPlaying(false); };

    audio.addEventListener("loadedmetadata", onLoaded);
    audio.addEventListener("canplaythrough", onCanPlay);
    audio.addEventListener("timeupdate", onTime);
    audio.addEventListener("waiting", onWaiting);
    audio.addEventListener("playing", onPlaying);
    audio.addEventListener("pause", onPause);
    audio.addEventListener("ended", onEnded);
    audio.addEventListener("error", onError);
    audio.load();

    return () => {
      audio.removeEventListener("loadedmetadata", onLoaded);
      audio.removeEventListener("canplaythrough", onCanPlay);
      audio.removeEventListener("timeupdate", onTime);
      audio.removeEventListener("waiting", onWaiting);
      audio.removeEventListener("playing", onPlaying);
      audio.removeEventListener("pause", onPause);
      audio.removeEventListener("ended", onEnded);
      audio.removeEventListener("error", onError);
    };
  }, [settle, audioReady, src]);

  /* One sound at a time across the whole app: a feed voice note starting up
     pauses this bubble, and vice versa. */
  const tokenRef = useRef(Symbol("audio-message"));
  useEffect(() => onAudioClaim((token) => {
    if (token === tokenRef.current) return;
    const audio = audioRef.current;
    if (audio && !audio.paused) audio.pause();
  }), []);

  const togglePlay = (e) => {
    e?.stopPropagation?.();
    const audio = audioRef.current;
    if (!audio) return;
    if (!audio.paused) {
      audio.pause();
      setIsLoading(false);
      return;
    }
    claimAudio(tokenRef.current);
    setIsLoading(true);
    audio.play().catch(() => { setIsLoading(false); setIsPlaying(false); });
  };

  /* Drag anywhere on the bars to seek — no separate slider needed. */
  const seekFromEvent = (clientX) => {
    const host = barsRef.current;
    const audio = audioRef.current;
    if (!host || !audio || !duration || !audioReady) return;
    const rect = host.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    audio.currentTime = ratio * duration;
    setCurrentTime(audio.currentTime);
  };

  const onPointerDown = (e) => {
    e.stopPropagation();
    draggingRef.current = true;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    seekFromEvent(e.clientX);
  };
  const onPointerMove = (e) => { if (draggingRef.current) seekFromEvent(e.clientX); };
  const onPointerUp = () => { draggingRef.current = false; };

  return (
    <div
      className={`am-root${isPlaying ? " is-playing" : ""}${compact ? " is-compact" : ""}`}
      style={{
        ...(barColor ? { "--am-accent": barColor } : null),
        ...(backgroundImage
          ? { backgroundImage: `url(${backgroundImage})`, backgroundSize: "cover", backgroundPosition: "center" }
          : null),
      }}
    >
      <audio ref={audioRef} src={src} preload="metadata" />

      <button
        type="button"
        className="am-play"
        onClick={togglePlay}
        aria-label={isPlaying ? "Pause" : "Play"}
      >
        {isLoading ? <span className="am-spinner" /> : isPlaying ? <Pause size={15} /> : <Play size={15} />}
      </button>

      <div
        ref={barsRef}
        className="am-bars"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        role="slider"
        aria-label="Seek"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(progressPercent)}
      >
        {bars.map((h, i) => (
          <span
            key={i}
            className={`am-bar${(i / bars.length) * 100 <= progressPercent ? " is-played" : ""}`}
            style={{ "--am-h": `${Math.round(h * 100)}%` }}
          />
        ))}
      </div>

      <span className="am-time">
        {formatTime(currentTime)}
        <i>/</i>
        {audioReady ? formatTime(duration) : "0:00"}
      </span>
    </div>
  );
};

export default AudioMessage;
