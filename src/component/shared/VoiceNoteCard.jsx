import React, {
  forwardRef,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Play, Pause, Mic } from "lucide-react";
import { useAudioPlayer } from "../../context/AudioPlayerContext";
import { waveformFor } from "../../utils/waveform";
import "../../styles/voicenotecard.css";

/**
 * A voice note in a post or a chat bubble.
 *
 * The bars are a stable fingerprint of the clip, filled left-to-right as it
 * plays and reactive to the live frequency data while this note is the one
 * playing. Click or drag anywhere on them to seek. Compact enough for a chat
 * bubble, legible enough for the feed.
 */
const VoiceNoteCard = forwardRef(function VoiceNoteCard(
  {
    audioUrl,
    meta = null,
    compact = false,
    duration: hintedDuration,
    /**
     * Set by the floating player, which renders this same card. A floating
     * copy must not register itself as the note's location, nor report its
     * own visibility — it is always visible, which would hide itself.
     */
    detached = false,
  },
  forwardedRef
) {
  const {
    currentUrl,
    isPlaying,
    isLoading,
    togglePlay,
    seek,
    analyserRef,
    setActiveInView,
    currentTime,
    duration,
    rate,
    cycleRate,
    registerCard,
    formatTime,
  } = useAudioPlayer();

  const cardRef = useRef(null);
  const barsRef = useRef(null);
  const rafRef = useRef(null);
  const draggingRef = useRef(false);

  const isCurrent = currentUrl === audioUrl;
  const isActive = isCurrent && isPlaying;

  const bars = useMemo(() => waveformFor(audioUrl, compact ? 32 : 44), [audioUrl, compact]);

  // Last known length for this clip, so a paused note still shows a duration.
  const [knownDuration, setKnownDuration] = useState(hintedDuration || 0);
  useEffect(() => {
    if (isCurrent && duration) setKnownDuration(duration);
  }, [isCurrent, duration]);

  const shownTime = isCurrent ? currentTime : 0;
  const shownDuration = (isCurrent && duration) || knownDuration || 0;
  const pct = shownDuration ? Math.min(100, (shownTime / shownDuration) * 100) : 0;

  /* Expose the card element: the floating player scrolls back to it. */
  const attachRef = useCallback((el) => {
    cardRef.current = el;
    if (!detached) registerCard(audioUrl, el);
    if (typeof forwardedRef === "function") forwardedRef(el);
    else if (forwardedRef) forwardedRef.current = el;
  }, [audioUrl, detached, registerCard, forwardedRef]);

  useEffect(() => {
    if (detached) return undefined;
    return () => registerCard(audioUrl, null);
  }, [audioUrl, detached, registerCard]);

  /* ── Tell the provider whether the playing card is on screen ───── */
  useEffect(() => {
    const el = cardRef.current;
    if (!el || !isCurrent || detached) return;
    const observer = new IntersectionObserver(
      ([entry]) => setActiveInView(entry.isIntersecting),
      { threshold: 0.35 }
    );
    observer.observe(el);
    return () => {
      observer.disconnect();
      // Unmounting (page change, list virtualised away) counts as off-screen,
      // so the floating card takes over instead of the note going silent
      // with nothing on screen to control it.
      setActiveInView(false);
    };
  }, [isCurrent, detached, setActiveInView]);

  /* ── Live reaction to the audio while this note is playing ─────── */
  useEffect(() => {
    if (!isActive) {
      cancelAnimationFrame(rafRef.current);
      const host = barsRef.current;
      if (host) {
        for (const bar of host.children) bar.style.removeProperty("--vn-live");
      }
      return;
    }

    const analyser = analyserRef.current;
    const host = barsRef.current;
    if (!analyser || !host) return;

    const data = new Uint8Array(analyser.frequencyBinCount);
    const draw = () => {
      rafRef.current = requestAnimationFrame(draw);
      analyser.getByteFrequencyData(data);
      const children = host.children;
      const count = children.length;
      for (let i = 0; i < count; i++) {
        // Map the bar across the lower (voiced) half of the spectrum.
        const bin = Math.floor((i / count) * (data.length * 0.75));
        const amp = data[bin] / 255;
        children[i].style.setProperty("--vn-live", (0.55 + amp * 0.95).toFixed(3));
      }
    };
    draw();
    return () => cancelAnimationFrame(rafRef.current);
  }, [isActive, analyserRef]);

  /* ── Seek by pointer anywhere on the bars ──────────────────────── */
  const seekFromEvent = useCallback((clientX) => {
    const host = barsRef.current;
    if (!host || !shownDuration) return;
    const rect = host.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    seek(ratio * 100);
  }, [seek, shownDuration]);

  const onPointerDown = (e) => {
    if (!isCurrent) return;
    e.stopPropagation();
    draggingRef.current = true;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    seekFromEvent(e.clientX);
  };
  const onPointerMove = (e) => {
    if (!draggingRef.current) return;
    seekFromEvent(e.clientX);
  };
  const onPointerUp = () => { draggingRef.current = false; };

  return (
    <div
      ref={attachRef}
      className={`vn-card ${isActive ? "is-playing" : ""} ${compact ? "is-compact" : ""}`}
    >
      <button
        type="button"
        className="vn-play"
        onClick={(e) => { e.stopPropagation(); togglePlay(audioUrl, meta); }}
        aria-label={isActive ? "Pause voice note" : "Play voice note"}
      >
        {isLoading && isCurrent
          ? <span className="vn-spinner" />
          : isActive ? <Pause size={17} /> : <Play size={17} />}
      </button>

      <div className="vn-main">
        <div
          ref={barsRef}
          className="vn-bars"
          style={{ "--vn-pct": `${pct}%` }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          role={isCurrent ? "slider" : undefined}
          aria-label={isCurrent ? "Seek within the voice note" : undefined}
          aria-valuenow={isCurrent ? Math.round(pct) : undefined}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          {bars.map((h, i) => (
            <span
              key={i}
              className={`vn-bar ${(i / bars.length) * 100 <= pct ? "is-played" : ""}`}
              style={{ "--vn-h": `${Math.round(h * 100)}%` }}
            />
          ))}
        </div>

        <div className="vn-foot">
          <span className="vn-kind"><Mic size={11} /> Voice note</span>
          <span className="vn-time">
            {formatTime(isCurrent ? shownTime : shownDuration)}
            {isCurrent && shownDuration ? ` / ${formatTime(shownDuration)}` : ""}
          </span>
          <button
            type="button"
            className={`vn-rate ${rate !== 1 ? "is-on" : ""}`}
            onClick={(e) => { e.stopPropagation(); cycleRate(); }}
            aria-label={`Playback speed ${rate}×`}
            title="Playback speed"
          >
            {rate}×
          </button>
        </div>
      </div>
    </div>
  );
});

export default VoiceNoteCard;
