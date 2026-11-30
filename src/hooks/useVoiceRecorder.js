import { useState, useRef, useCallback, useEffect } from "react";
import toast from "react-hot-toast";

export const MAX_RECORD_SECONDS = 300; // 5 minutes

const PREFERRED_MIME = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/ogg;codecs=opus",
  "audio/ogg",
  "audio/mp4",
];

/**
 * Voice note recording, lifted out of ChatBox unchanged in behaviour but
 * self-contained — it was ~240 lines of MediaRecorder plumbing tangled
 * with eight pieces of unrelated chat state.
 *
 * Fixes along the way:
 *  • the microphone track is now always stopped, including when the
 *    component unmounts mid-recording (it used to leak the stream, leaving
 *    the browser's recording indicator on);
 *  • the blob URL is revoked when it is replaced or discarded;
 *  • a denied permission reports through the app's toast rather than a
 *    native alert().
 */
export default function useVoiceRecorder({ onError } = {}) {
  const [recording, setRecording] = useState(false);
  const [paused, setPaused] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [audioUrl, setAudioUrl] = useState(null);

  const recorderRef = useRef(null);
  const streamRef = useRef(null);
  const chunksRef = useRef([]);
  const timerRef = useRef(null);
  const startedAtRef = useRef(null);
  const pausedTotalRef = useRef(0);
  const pausedAtRef = useRef(null);
  const pausedRef = useRef(false);
  const discardRef = useRef(false);
  const mimeRef = useRef("audio/webm");
  const urlRef = useRef(null);

  const releaseStream = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  const setUrl = useCallback((next) => {
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = next;
    setAudioUrl(next);
  }, []);

  const clearTimer = useCallback(() => {
    clearInterval(timerRef.current);
    timerRef.current = null;
  }, []);

  const stop = useCallback(() => {
    const rec = recorderRef.current;
    if (rec && rec.state !== "inactive") rec.stop();
    else setRecording(false);
    clearTimer();
    pausedRef.current = false;
    setPaused(false);
  }, [clearTimer]);

  const start = useCallback(async () => {
    if (recording) return;
    discardRef.current = false;

    if (!navigator.mediaDevices?.getUserMedia) {
      toast.error("Voice notes need a secure (https) page and microphone support.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const mime = PREFERRED_MIME.find((t) => MediaRecorder.isTypeSupported(t)) || "";
      const recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : {});
      recorderRef.current = recorder;
      mimeRef.current = recorder.mimeType || mime || "audio/webm";
      chunksRef.current = [];

      recorder.ondataavailable = (e) => {
        if (e.data?.size > 0) chunksRef.current.push(e.data);
      };

      recorder.onstop = () => {
        const discard = discardRef.current;
        discardRef.current = false;
        setRecording(false);
        setPaused(false);
        pausedRef.current = false;
        releaseStream();
        clearTimer();

        if (discard) {
          setUrl(null);
          setSeconds(0);
          return;
        }
        const blob = new Blob(chunksRef.current, { type: mimeRef.current });
        if (blob.size > 0) setUrl(URL.createObjectURL(blob));
        else {
          setUrl(null);
          toast.error("That recording came out empty. Please try again.");
        }
      };

      recorder.onerror = (e) => {
        console.error("MediaRecorder error:", e);
        setRecording(false);
        setPaused(false);
        pausedRef.current = false;
        releaseStream();
        clearTimer();
        toast.error("Recording stopped unexpectedly.");
      };

      setRecording(true);
      setPaused(false);
      setSeconds(0);
      pausedTotalRef.current = 0;
      pausedAtRef.current = null;
      startedAtRef.current = Date.now();

      timerRef.current = setInterval(() => {
        if (pausedRef.current || !startedAtRef.current) return;
        const elapsed = Math.floor(
          (Date.now() - startedAtRef.current - pausedTotalRef.current) / 1000
        );
        setSeconds(elapsed);
        if (elapsed >= MAX_RECORD_SECONDS) stop();
      }, 200);

      recorder.start(1000);
    } catch (err) {
      console.error("Microphone error:", err);
      releaseStream();
      setRecording(false);
      const denied =
        err?.name === "NotAllowedError" || err?.name === "PermissionDeniedError";
      toast.error(
        denied
          ? "Microphone access was blocked. Allow it in your browser settings to send voice notes."
          : "Couldn't start recording."
      );
      onError?.(err);
    }
  }, [recording, releaseStream, clearTimer, setUrl, stop, onError]);

  const cancel = useCallback(() => {
    discardRef.current = true;
    const rec = recorderRef.current;
    if (rec && rec.state !== "inactive") {
      stop();
    } else {
      releaseStream();
      clearTimer();
      setUrl(null);
      setRecording(false);
      setSeconds(0);
    }
  }, [stop, releaseStream, clearTimer, setUrl]);

  const togglePause = useCallback(() => {
    const rec = recorderRef.current;
    if (!rec || rec.state === "inactive") return;
    if (pausedRef.current) {
      pausedTotalRef.current += Date.now() - (pausedAtRef.current || Date.now());
      pausedAtRef.current = null;
      rec.resume();
      pausedRef.current = false;
      setPaused(false);
    } else {
      pausedAtRef.current = Date.now();
      rec.pause();
      pausedRef.current = true;
      setPaused(true);
    }
  }, []);

  /** Drop the finished recording without touching the live stream. */
  const discard = useCallback(() => {
    setUrl(null);
    setSeconds(0);
  }, [setUrl]);

  // ✅ Unmounting mid-recording used to leave the microphone open.
  useEffect(
    () => () => {
      clearInterval(timerRef.current);
      const rec = recorderRef.current;
      if (rec && rec.state !== "inactive") {
        discardRef.current = true;
        try {
          rec.stop();
        } catch {
          /* already torn down */
        }
      }
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      urlRef.current = null;
    },
    []
  );

  return {
    recording,
    paused,
    seconds,
    audioUrl,
    start,
    stop,
    cancel,
    discard,
    togglePause,
    mimeType: mimeRef.current,
  };
}
