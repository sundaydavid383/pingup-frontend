import React, { useEffect, useRef, useState } from "react";
import { avatarColor, avatarUrlOf, initialsOf } from "../../utils/avatarColor";
import { resolveAvatar, subscribeAvatar, MAX_ATTEMPTS } from "../../utils/avatarResolver";

/**
 * A user's real photo. The coloured initials are a LAST resort, shown only when:
 *   • the server confirms the account has no photo, or
 *   • the photo could not be fetched after MAX_ATTEMPTS (5) tries.
 * While we're still finding out, a neutral shimmer is shown — never initials.
 *
 * Many user objects in the app are partial (socket payloads, lean server
 * populates) and simply don't carry the photo URL. "No URL on this object" is
 * therefore not proof of "no photo": we look the person up (batched + cached
 * in utils/avatarResolver) before deciding.
 */
const BACKOFF_MS = [1000, 2000, 4000, 8000, 15000];

const withRetryParam = (url, n) => {
  if (!n || url.startsWith("data:") || url.startsWith("blob:")) return url;
  return `${url}${url.includes("?") ? "&" : "?"}r=${n}`;
};

const ProfileAvatar = ({
  user,
  size = 50,
  className = "",
  online,
  ring = true,
  onClick,
  title,
}) => {
  const directUrl = avatarUrlOf(user);
  const userId = user?._id ? String(user._id) : "";

  // Server lookup — only when the object we got has no photo URL, or the URL
  // it had kept failing (it may be stale).
  const [lookup, setLookup] = useState(() =>
    !directUrl && userId ? resolveAvatar(userId) : null
  );
  const [imgAttempt, setImgAttempt] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [gaveUpOnDirect, setGaveUpOnDirect] = useState(false);
  const timerRef = useRef(null);

  const needLookup = Boolean(userId) && (!directUrl || gaveUpOnDirect);

  useEffect(() => {
    if (!needLookup) return;
    setLookup(resolveAvatar(userId));
    return subscribeAvatar(userId, setLookup);
  }, [needLookup, userId]);

  const url = directUrl && !gaveUpOnDirect
    ? directUrl
    : lookup?.status === "found" ? lookup.url : "";

  // New photo → fresh start.
  useEffect(() => {
    setImgAttempt(0);
    setLoaded(false);
  }, [url]);
  useEffect(() => { setGaveUpOnDirect(false); }, [directUrl]);
  useEffect(() => () => clearTimeout(timerRef.current), []);

  // Back online after giving up on the image → try it again from scratch.
  useEffect(() => {
    if (imgAttempt < MAX_ATTEMPTS) return;
    const retry = () => setImgAttempt(0);
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, [imgAttempt]);

  if (!user) return null;

  const imgFailedForGood = Boolean(url) && imgAttempt >= MAX_ATTEMPTS;
  const showingPhoto = Boolean(url) && loaded && !imgFailedForGood;

  // Initials only when we're sure: no photo on the account, lookups exhausted,
  // or the photo itself failed every retry. No id to look up = nothing to wait for.
  const sureNoPhoto =
    (!url && (!userId || lookup?.status === "none" || lookup?.status === "failed")) ||
    (imgFailedForGood && (!userId || lookup?.status === "none" || lookup?.status === "failed" || lookup?.url === url));
  const showInitials = !showingPhoto && sureNoPhoto;
  const showShimmer = !showingPhoto && !showInitials;

  const handleError = () => {
    clearTimeout(timerRef.current);
    const next = imgAttempt + 1;
    if (next < MAX_ATTEMPTS) {
      timerRef.current = setTimeout(() => setImgAttempt(next), BACKOFF_MS[imgAttempt] || 15000);
      return;
    }
    setImgAttempt(next);
    // A URL that came with the object may be stale — ask the server for the current one.
    if (directUrl && !gaveUpOnDirect && userId) setGaveUpOnDirect(true);
  };

  const px = typeof size === "number" ? `${size}px` : size;
  const numeric = typeof size === "number" ? size : 40;
  const { background, color } = avatarColor(user);
  const initials = initialsOf(user.name, user.username);

  return (
    <div
      className={`pa-root${showingPhoto ? " pa-has-photo" : ""}${showShimmer ? " pa-loading" : ""} ${className}`}
      onClick={onClick}
      title={title}
      aria-busy={showShimmer || undefined}
      style={{
        width: px,
        height: px,
        position: "relative",
        flexShrink: 0,
        borderRadius: "50%",
        overflow: "hidden",
        userSelect: "none",
        background: showInitials ? background : "var(--pro-surface-2, #e2e8f0)",
        color,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontSize: `${Math.max(numeric * 0.38, 9)}px`,
        fontWeight: 600,
        letterSpacing: "0.02em",
        lineHeight: 1,
        textTransform: "uppercase",
        boxShadow: ring
          ? `inset 0 0 0 1px ${showInitials ? "rgba(255,255,255,0.18)" : "rgba(15,23,42,0.10)"}`
          : "none",
        cursor: onClick ? "pointer" : undefined,
      }}
    >
      {showInitials && <span>{initials}</span>}

      {url && !imgFailedForGood && (
        <img
          key={`${url}#${imgAttempt}`}
          src={withRetryParam(url, imgAttempt)}
          alt={user.name ? `${user.name}'s profile photo` : ""}
          decoding="async"
          onLoad={() => setLoaded(true)}
          onError={handleError}
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
            opacity: loaded ? 1 : 0,
            transition: "opacity .18s ease",
          }}
        />
      )}

      {online && (
        <span
          aria-label="Online"
          style={{
            position: "absolute",
            right: 0,
            bottom: 0,
            width: Math.max(numeric * 0.26, 8),
            height: Math.max(numeric * 0.26, 8),
            borderRadius: "50%",
            background: "#22c55e",
            border: "2px solid var(--pro-surface, #fff)",
            zIndex: 2,
          }}
        />
      )}
    </div>
  );
};

export default ProfileAvatar;
