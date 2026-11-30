/**
 * A stable fake waveform for a voice note.
 *
 * We don't decode the audio to get real peaks — that would mean downloading
 * and decoding every clip in the feed. Instead each url maps deterministically
 * to the same bar heights every time, so a given note always looks like
 * itself, with a speech-like envelope (quiet at the ends, busy in the middle)
 * rather than uniform noise.
 */
export function waveformFor(url, bars = 44) {
  let seed = 2166136261;
  const key = String(url || "voice");
  for (let i = 0; i < key.length; i++) {
    seed ^= key.charCodeAt(i);
    seed = Math.imul(seed, 16777619);
  }

  const next = () => {
    // xorshift32 — cheap, and good enough to look organic.
    seed ^= seed << 13; seed >>>= 0;
    seed ^= seed >> 17;
    seed ^= seed << 5;  seed >>>= 0;
    return seed / 4294967296;
  };

  const out = new Array(bars);
  let level = 0.45;
  for (let i = 0; i < bars; i++) {
    // Random walk keeps neighbouring bars related, like real speech.
    level += (next() - 0.5) * 0.55;
    level = Math.min(0.98, Math.max(0.16, level));
    // Taper the ends so it reads as a clip rather than a wall.
    const edge = Math.sin((Math.PI * (i + 0.5)) / bars) ** 0.45;
    out[i] = Math.max(0.14, level * edge);
  }
  return out;
}
