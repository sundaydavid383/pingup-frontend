import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { claimAudio, onAudioClaim } from "../utils/audioFocus";

/** Identifies this player when claiming audio focus across the app. */
const FOCUS_TOKEN = Symbol("feed-voice-player");

/**
 * One <audio> element for the whole app, shared by every voice-note card and
 * by the floating card that keeps playing after a card scrolls away.
 *
 * Cards report their own visibility. The moment the card that owns the sound
 * leaves the screen, the floating card appears; scroll back and it hides
 * again. Cancelling stops playback and marks that url dismissed so the same
 * scroll position can't bring it straight back.
 */
const AudioPlayerContext = createContext(null);

export const useAudioPlayer = () => {
  const ctx = useContext(AudioPlayerContext);
  if (!ctx) throw new Error("useAudioPlayer must be used inside AudioPlayerProvider");
  return ctx;
};

export const formatAudioTime = (seconds) => {
  if (!seconds || !isFinite(seconds)) return "0:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs < 10 ? "0" : ""}${secs}`;
};

export const AudioPlayerProvider = ({ children }) => {
  const audioRef = useRef(null);
  const audioCtxRef = useRef(null);
  const analyserRef = useRef(null);
  const sourceRef = useRef(null);

  const [currentUrl, setCurrentUrl] = useState(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [rate, setRate] = useState(1);
  const [meta, setMeta] = useState(null);     // { author, text, postId }
  const [activeInView, setActiveInView] = useState(true);

  // url → card element, so the floating card can scroll back to the source.
  const cardRefs = useRef({});
  const dismissedRef = useRef(null);

  const registerCard = useCallback((url, el) => {
    if (!url) return;
    if (el) cardRefs.current[url] = el;
    else delete cardRefs.current[url];
  }, []);

  const scrollToCurrentAudio = useCallback(() => {
    const el = cardRefs.current[currentUrl];
    if (el?.scrollIntoView) el.scrollIntoView({ behavior: "smooth", block: "center" });
    return !!el;
  }, [currentUrl]);

  /* ── The single audio element ──────────────────────────────────── */
  useEffect(() => {
    const audio = new Audio();
    audio.crossOrigin = "anonymous"; // required to analyse remote (Cloudinary) audio
    audio.preload = "metadata";
    audioRef.current = audio;

    const onTime = () => {
      setCurrentTime(audio.currentTime);
      setProgress(audio.duration ? (audio.currentTime / audio.duration) * 100 : 0);
    };
    const onMeta = () => setDuration(audio.duration || 0);
    const onEnded = () => { setIsPlaying(false); setProgress(100); };
    const onWaiting = () => setIsLoading(true);
    const onReady = () => setIsLoading(false);
    const onPlayEvt = () => setIsPlaying(true);
    const onPauseEvt = () => setIsPlaying(false);
    const onError = () => { setIsLoading(false); setIsPlaying(false); };

    audio.addEventListener("timeupdate", onTime);
    audio.addEventListener("loadedmetadata", onMeta);
    audio.addEventListener("durationchange", onMeta);
    audio.addEventListener("ended", onEnded);
    audio.addEventListener("waiting", onWaiting);
    audio.addEventListener("canplay", onReady);
    audio.addEventListener("playing", onReady);
    audio.addEventListener("play", onPlayEvt);
    audio.addEventListener("pause", onPauseEvt);
    audio.addEventListener("error", onError);

    return () => {
      audio.pause();
      audio.removeEventListener("timeupdate", onTime);
      audio.removeEventListener("loadedmetadata", onMeta);
      audio.removeEventListener("durationchange", onMeta);
      audio.removeEventListener("ended", onEnded);
      audio.removeEventListener("waiting", onWaiting);
      audio.removeEventListener("canplay", onReady);
      audio.removeEventListener("playing", onReady);
      audio.removeEventListener("play", onPlayEvt);
      audio.removeEventListener("pause", onPauseEvt);
      audio.removeEventListener("error", onError);
    };
  }, []);

  /* ── Web Audio graph, built on first play (needs a user gesture) ── */
  const initAudioGraph = useCallback(() => {
    if (audioCtxRef.current) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx || !audioRef.current) return;
    try {
      const ctx = new AudioCtx();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      analyser.smoothingTimeConstant = 0.8;
      const source = ctx.createMediaElementSource(audioRef.current);
      source.connect(analyser);
      analyser.connect(ctx.destination);
      audioCtxRef.current = ctx;
      analyserRef.current = analyser;
      sourceRef.current = source;
    } catch {
      // A cross-origin file without CORS headers can't be analysed. Playback
      // still works; the cards fall back to a non-reactive waveform.
      audioCtxRef.current = null;
    }
  }, []);

  /* Is the card that owns this url at least partly on screen right now?
     `null` means we can't tell (the card is unmounted), which the caller
     treats as "leave the current answer alone". Mirrors the 0.35 threshold
     the cards' own IntersectionObserver uses. */
  const measureCardInView = useCallback((url) => {
    const el = cardRefs.current[url];
    if (!el?.getBoundingClientRect) return null;
    const rect = el.getBoundingClientRect();
    if (!rect.height) return null;
    const visible = Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, 0);
    return visible / rect.height >= 0.35;
  }, []);

  const play = useCallback(async (url, nextMeta = null) => {
    const audio = audioRef.current;
    if (!audio || !url) return;

    initAudioGraph();
    if (audioCtxRef.current?.state === "suspended") {
      try { await audioCtxRef.current.resume(); } catch { /* ignore */ }
    }

    if (dismissedRef.current === url) dismissedRef.current = null;

    // Pause any chat bubble or composer preview that's talking.
    claimAudio(FOCUS_TOKEN);

    const isNewTrack = audio.src !== url && audio.currentSrc !== url;
    if (isNewTrack) {
      audio.src = url;
      setCurrentUrl(url);
      setCurrentTime(0);
      setProgress(0);
      setDuration(0);
    }
    if (nextMeta) setMeta(nextMeta);
    audio.playbackRate = rate;

    /* A new note starts out assumed on-screen — the tap came from its card,
       and its observer corrects us a frame later. RESUMING the note that is
       already loaded must NOT claim that, though: the play may well have come
       from the floating player while the card is still scrolled away, and
       saying "in view" there hid the float mid-playback, leaving the listener
       with sound and no controls. Re-measure instead; if the card is gone
       entirely, keep the answer we already had. */
    if (isNewTrack) {
      setActiveInView(true);
    } else {
      const onScreen = measureCardInView(url);
      if (onScreen !== null) setActiveInView(onScreen);
    }
    setIsLoading(true);

    try {
      await audio.play();
    } catch {
      setIsLoading(false);
    }
  }, [initAudioGraph, rate, measureCardInView]);

  const pause = useCallback(() => {
    audioRef.current?.pause();
  }, []);

  /* Something else started playing — stand down. */
  useEffect(() => onAudioClaim((token) => {
    if (token === FOCUS_TOKEN) return;
    audioRef.current?.pause();
  }), []);

  const togglePlay = useCallback((url, nextMeta) => {
    if (isPlaying && currentUrl === url) pause();
    else play(url, nextMeta);
  }, [isPlaying, currentUrl, pause, play]);

  const clearAudio = useCallback(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
    }
    dismissedRef.current = currentUrl;
    setIsPlaying(false);
    setCurrentUrl(null);
    setMeta(null);
    setProgress(0);
    setCurrentTime(0);
    setDuration(0);
    setIsLoading(false);
    setActiveInView(true);
  }, [currentUrl]);

  const seek = useCallback((percent) => {
    const audio = audioRef.current;
    if (!audio?.duration) return;
    const clamped = Math.min(100, Math.max(0, percent));
    audio.currentTime = (clamped / 100) * audio.duration;
    setProgress(clamped);
    setCurrentTime(audio.currentTime);
  }, []);

  const seekTo = useCallback((seconds) => {
    const audio = audioRef.current;
    if (!audio?.duration) return;
    audio.currentTime = Math.min(Math.max(0, seconds), audio.duration);
    setCurrentTime(audio.currentTime);
    setProgress((audio.currentTime / audio.duration) * 100);
  }, []);

  const cycleRate = useCallback(() => {
    const steps = [1, 1.5, 2];
    setRate((prev) => {
      const next = steps[(steps.indexOf(prev) + 1) % steps.length];
      if (audioRef.current) audioRef.current.playbackRate = next;
      return next;
    });
  }, []);

  /* ── Lock-screen / notification-shade controls ─────────────────── */
  useEffect(() => {
    if (!("mediaSession" in navigator) || !currentUrl) return;
    try {
      navigator.mediaSession.metadata = new window.MediaMetadata({
        title: meta?.author ? `Voice note from ${meta.author}` : "Voice note",
        artist: meta?.text || "SpringsCircle",
      });
      navigator.mediaSession.playbackState = isPlaying ? "playing" : "paused";
      navigator.mediaSession.setActionHandler("play", () => play(currentUrl, meta));
      navigator.mediaSession.setActionHandler("pause", pause);
      navigator.mediaSession.setActionHandler("stop", clearAudio);
    } catch { /* MediaMetadata unsupported */ }
  }, [currentUrl, isPlaying, meta, play, pause, clearAudio]);

  const value = useMemo(() => ({
    audioRef,
    analyserRef,
    currentUrl,
    isPlaying,
    isLoading,
    progress,
    currentTime,
    duration,
    rate,
    meta,
    activeInView,
    setActiveInView,
    registerCard,
    scrollToCurrentAudio,
    isDismissed: (url) => dismissedRef.current === url,
    play,
    pause,
    togglePlay,
    seek,
    seekTo,
    cycleRate,
    clearAudio,
    formatTime: formatAudioTime,
  }), [
    currentUrl, isPlaying, isLoading, progress, currentTime, duration, rate, meta,
    activeInView, registerCard, scrollToCurrentAudio, play, pause, togglePlay,
    seek, seekTo, cycleRate, clearAudio,
  ]);

  return (
    <AudioPlayerContext.Provider value={value}>{children}</AudioPlayerContext.Provider>
  );
};
