// utils/location.js — the city and coordinates we attach to an account.
//
// This used to call navigator.geolocation the moment it was imported into a
// page, which meant the browser's permission panel appeared out of nowhere
// during login and on the first feed load, with nothing on screen to say why.
// It now never prompts: it reads a position only when permission has already
// been given, and otherwise raises the in-app consent bar and returns what we
// last knew. `LocationConsentBar` owns the one call that can prompt.

import {
  cacheCoords,
  coordsAreFresh,
  getPositionOnce,
  hasGeolocation,
  isSecureForLocation,
  queryLocationPermission,
  readCachedCoords,
  readConsent,
  wantLocation,
} from "./locationConsent";

/** Turn coordinates into a city and country. Best-effort — a failure here
 *  still leaves us with usable coordinates. */
async function reverseGeocode(latitude, longitude) {
  const apiKey = import.meta.env.VITE_OPENCAGE_API_KEY;
  if (!apiKey) return {};
  try {
    const res = await fetch(
      `https://api.opencagedata.com/geocode/v1/json?q=${latitude}+${longitude}&key=${apiKey}`
    );
    const data = await res.json();
    const c = data?.results?.[0]?.components;
    if (!c) return {};
    return {
      city: c.city || c.town || c.village || c.county || "",
      country: c.country || "",
    };
  } catch (err) {
    console.warn("⚠️ Couldn't resolve a city name:", err.message);
    return {};
  }
}

/**
 * May we read a position without a panel appearing?
 *
 * Only when the browser says the permission is already granted. Safari keeps
 * geolocation out of the Permissions API ("unknown"), so there we go on our
 * own record of having been through the bar and been accepted.
 */
async function canReadSilently() {
  if (!hasGeolocation() || !isSecureForLocation()) return false;
  const state = await queryLocationPermission();
  if (state === "granted") return true;
  if (state === "unknown") return readConsent().state === "accepted";
  return false;
}

/**
 * Read a fresh position and resolve its city. Assumes permission is settled —
 * the consent bar calls this after someone has pressed Allow.
 * @returns {Promise<{latitude:number, longitude:number, city?:string, country?:string}>}
 */
export async function resolveLocation({ highAccuracy = false } = {}) {
  const pos = await getPositionOnce({ highAccuracy });
  const { latitude, longitude } = pos.coords;
  const place = await reverseGeocode(latitude, longitude);
  const data = { latitude, longitude, ...place };
  cacheCoords(data);
  return data;
}

/**
 * The location to send with a request, without ever prompting.
 *
 * - Fresh cached value → that.
 * - Permission already granted → a quiet refresh.
 * - Otherwise → raise the consent bar and hand back whatever we last knew
 *   (possibly nothing). Callers must cope with `{}`; every one of them
 *   treats the fields as optional.
 *
 * @param {{reason?: string, ask?: boolean}} opts
 *        reason — which feature wants it, shown in the bar
 *        ask    — false to stay silent instead of raising the bar
 */
const location = async ({ reason = "feed", ask = true } = {}) => {
  /** Drop the cache timestamp — callers send these straight to the API. */
  const payload = ({ latitude, longitude, city, country }) => ({
    latitude,
    longitude,
    city,
    country,
  });

  const cached = readCachedCoords();
  if (coordsAreFresh(cached)) return payload(cached);

  if (await canReadSilently()) {
    try {
      return await resolveLocation();
    } catch (err) {
      console.warn("⚠️ Location read failed:", err?.message || err);
    }
  } else if (ask) {
    // Nothing happens on screen unless there's actually something to ask.
    wantLocation(reason);
  }

  // Stale beats nothing: a city rarely changes.
  return cached ? payload(cached) : {};
};

export default location;
