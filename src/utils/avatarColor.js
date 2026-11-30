/**
 * Avatar fallback colours.
 *
 * The old palette was a set of very pale pastels (#f3f4f6, #fcd34d, #fbcfe8…)
 * drawn with dark slate text. They read as washed-out, carried almost no
 * contrast, and had nothing in common with the app's blue brand.
 *
 * This palette is a family of deep, saturated tones held at roughly the same
 * lightness so a wall of avatars reads as one system. Every one of them clears
 * 4.5:1 against white text, so the initials are always legible, and the hues
 * are picked to sit next to the brand blue (#2f5bd8) without clashing.
 */

/** Deep tones, all safe with white text. Each is [base, darker] for a gradient. */
export const AVATAR_COLORS = [
  ["#2f5bd8", "#1e3a9a"], // brand blue
  ["#1d4ed8", "#1e3a8a"], // royal blue
  ["#4338ca", "#312e81"], // indigo
  ["#6d28d9", "#4c1d95"], // violet
  ["#9333ea", "#6b21a8"], // purple
  ["#be185d", "#831843"], // magenta
  ["#be123c", "#881337"], // crimson
  ["#c2410c", "#7c2d12"], // burnt orange
  ["#b45309", "#78350f"], // amber bark
  ["#15803d", "#14532d"], // forest
  ["#0f766e", "#134e4a"], // teal
  ["#0e7490", "#164e63"], // cyan deep
  ["#0369a1", "#075985"], // ocean
  ["#475569", "#1e293b"], // slate
];

/**
 * The pale colours the server used to hand out. We treat a stored value from
 * this list as "never chosen" and derive a fresh colour instead, so existing
 * accounts get the new palette without a database migration. A colour outside
 * this list was picked deliberately, so we keep it.
 */
const LEGACY_PALETTE = new Set([
  "#f3f4f6", "#d1d5db", "#6ee7b7", "#fcd34d", "#fde68a", "#fbcfe8",
  "#c7d2fe", "#e0e7ff", "#fed7aa", "#a7f3d0", "#ddd6fe",
  "#999", "#999999", "#e6e2e2", "#b3b3b3", "#64748b",
]);

/** Stable 32-bit hash. Same seed always lands on the same colour. */
function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/** Relative luminance, for deciding whether text on a colour should be dark. */
function luminance(hex) {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  if (full.length !== 6) return 0;
  const channel = (v) => {
    const c = parseInt(v, 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return (
    0.2126 * channel(full.slice(0, 2)) +
    0.7152 * channel(full.slice(2, 4)) +
    0.0722 * channel(full.slice(4, 6))
  );
}

/**
 * Resolve the background a user's initials sit on.
 *
 * @param {object} user  needs any of _id / username / email / name, and
 *                       optionally a deliberately chosen profilePicBackground.
 * @returns {{ background: string, color: string, flat: string }}
 *          `background` is a gradient (or the custom colour), `flat` the solid
 *          base for places that can't take a gradient, `color` the text colour.
 */
export function avatarColor(user) {
  const custom = (user?.profilePicBackground || "").trim().toLowerCase();

  // A colour the user actually picked — honour it, and pick readable text.
  if (custom && !LEGACY_PALETTE.has(custom) && /^#([0-9a-f]{3}|[0-9a-f]{6})$/.test(custom)) {
    return {
      background: custom,
      flat: custom,
      color: luminance(custom) > 0.45 ? "#111827" : "#ffffff",
    };
  }

  const seed =
    user?._id || user?.id || user?.username || user?.email || user?.name || "user";
  const [base, deep] = AVATAR_COLORS[hash(String(seed)) % AVATAR_COLORS.length];
  return {
    background: `linear-gradient(140deg, ${base} 0%, ${deep} 100%)`,
    flat: base,
    color: "#ffffff",
  };
}

/** Initials for a name: "Grace Okon" → "GO", "madonna" → "M". */
export function initialsOf(name, username) {
  const source = (name || username || "").trim();
  if (!source) return "?";
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 1).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/**
 * Pick the profile picture URL off a user object, whichever shape it arrived
 * in. Different endpoints populate different field names.
 */
export function avatarUrlOf(user) {
  const raw =
    user?.profilePicUrl ||
    user?.profile_picture ||
    user?.profilePicture ||
    user?.profilePic ||
    user?.avatar ||
    user?.image ||
    "";
  const url = typeof raw === "string" ? raw.trim() : "";
  // Guard against placeholder junk some records carry.
  if (!url || url === "null" || url === "undefined") return "";
  return url;
}
