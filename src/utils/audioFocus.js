/**
 * One sound at a time.
 *
 * Audio plays from three independent places — the feed's shared voice-note
 * player, the chat bubbles, and composer previews — and none of them knew
 * about the others, so two clips could talk over each other. Each player
 * announces when it starts; everyone else pauses.
 *
 * A Symbol identifies the claimant, so a player can tell its own claim apart
 * from someone else's without any shared registry.
 */
const EVENT = "sc:audio-claim";

/** Announce that `token` is now the one playing. */
export function claimAudio(token) {
  window.dispatchEvent(new CustomEvent(EVENT, { detail: token }));
}

/**
 * Listen for another player taking over.
 * @param {(token: unknown) => void} handler called with the new claimant
 * @returns {() => void} unsubscribe
 */
export function onAudioClaim(handler) {
  const listener = (e) => handler(e.detail);
  window.addEventListener(EVENT, listener);
  return () => window.removeEventListener(EVENT, listener);
}
