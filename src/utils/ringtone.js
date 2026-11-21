// utils/ringtone.js — ringtone & ringback synthesised with Web Audio, so there
// is no audio file to load (or to 404) and it starts instantly.
let ctx = null;
let timer = null;
let active = null;

function audioCtx() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === "suspended") ctx.resume().catch(() => {});
  return ctx;
}

function tone(freqs, start, duration, gainValue) {
  const c = audioCtx();
  if (!c) return;
  const gain = c.createGain();
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(gainValue, start + 0.02);
  gain.gain.setValueAtTime(gainValue, start + duration - 0.05);
  gain.gain.linearRampToValueAtTime(0, start + duration);
  gain.connect(c.destination);
  freqs.forEach((f) => {
    const osc = c.createOscillator();
    osc.type = "sine";
    osc.frequency.value = f;
    osc.connect(gain);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  });
}

const PATTERNS = {
  // Warm two-note chime, repeated — the incoming ring.
  incoming: {
    period: 2600,
    play(t) {
      tone([659.25, 987.77], t, 0.32, 0.18);
      tone([587.33, 880], t + 0.38, 0.32, 0.16);
      tone([659.25, 987.77], t + 0.9, 0.32, 0.18);
      tone([587.33, 880], t + 1.28, 0.32, 0.16);
    },
    vibrate: [400, 200, 400],
  },
  // Classic ringback heard by the caller while waiting.
  outgoing: {
    period: 4000,
    play(t) {
      tone([440, 480], t, 1.6, 0.07);
    },
  },
};

export function startRingtone(kind = "incoming") {
  if (active === kind) return;
  stopRingtone();
  const p = PATTERNS[kind];
  const c = audioCtx();
  active = kind;
  const ring = () => {
    if (c) p.play(c.currentTime + 0.02);
    if (p.vibrate && navigator.vibrate) navigator.vibrate(p.vibrate);
  };
  ring();
  timer = setInterval(ring, p.period);
}

export function stopRingtone() {
  active = null;
  clearInterval(timer);
  timer = null;
  if (navigator.vibrate) navigator.vibrate(0);
}

/** Browsers only allow audio after a user gesture — unlock on first tap. */
export function primeAudioOnGesture() {
  const unlock = () => {
    audioCtx();
    window.removeEventListener("pointerdown", unlock);
    window.removeEventListener("keydown", unlock);
  };
  window.addEventListener("pointerdown", unlock, { once: true });
  window.addEventListener("keydown", unlock, { once: true });
}
