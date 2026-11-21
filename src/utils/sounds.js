// utils/sounds.js — Settings → Alerts → "In-app sounds".
// Kept on the device so playback can check it instantly.
const KEY = "sc_sounds";

export const soundsEnabled = () => {
  try { return localStorage.getItem(KEY) !== "off"; } catch { return true; }
};

export const setSoundsEnabled = (on) => {
  try { localStorage.setItem(KEY, on ? "on" : "off"); } catch { /* private mode */ }
};
