// utils/iceServers.js — fetched once from the API server and cached, so
// starting a call never waits on a network round trip.
import axiosBase from "./axiosBase";

const FALLBACK = [
  { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] },
  {
    urls: [
      "turn:openrelay.metered.ca:80",
      "turn:openrelay.metered.ca:443",
      "turn:openrelay.metered.ca:443?transport=tcp",
    ],
    username: "openrelayproject",
    credential: "openrelayproject",
  },
];

let cache = null;
let cacheTime = 0;
let inflight = null;
const TTL = 10 * 60 * 1000;

export function prefetchIceServers() {
  if (cache && Date.now() - cacheTime < TTL) return Promise.resolve(cache);
  if (inflight) return inflight;
  if (!localStorage.getItem("token")) return Promise.resolve(FALLBACK);
  inflight = axiosBase
    .get("/api/calls/webrtc/turn-servers", { timeout: 4000 })
    .then((res) => {
      const list = res.data?.iceServers;
      cache = Array.isArray(list) && list.length ? list : FALLBACK;
      cacheTime = Date.now();
      return cache;
    })
    .catch(() => FALLBACK)
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

/** Returns cached servers immediately, waiting at most `maxWaitMs` for a fetch. */
export async function getIceServers(maxWaitMs = 1500) {
  if (cache) {
    if (Date.now() - cacheTime > TTL) prefetchIceServers();
    return cache;
  }
  return Promise.race([prefetchIceServers(), new Promise((r) => setTimeout(() => r(FALLBACK), maxWaitMs))]);
}
