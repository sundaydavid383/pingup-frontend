// Single source of truth for the app-shell breakpoint.
// Below MOBILE_MAX: sidebar is an overlay drawer + bottom MobileNavbar.
// At/above it:      sidebar is docked and pushes the content.
// Keep in sync with the `max-width: 639px` rule in mobilenavbar.css
// (matches Tailwind's `sm` = 640px).
export const MOBILE_MAX = 639;
export const MOBILE_QUERY = `(max-width: ${MOBILE_MAX}px)`;

// Tablets / small laptops: the docked sidebar shows icons only so pages keep
// enough room (a full 240px sidebar left ~520px on a 768px iPad).
export const TABLET_MAX = 1023;
export const COMPACT_SIDEBAR_QUERY = `(min-width: ${MOBILE_MAX + 1}px) and (max-width: ${TABLET_MAX}px)`;
