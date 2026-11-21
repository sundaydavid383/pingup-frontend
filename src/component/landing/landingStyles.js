// Shared building blocks for the logged-out landing page, so every section
// uses the same spacing, headings and buttons.

export const DISPLAY_FONT = { fontFamily: "'Fraunces', Georgia, serif", fontWeight: 500 };

export const SECTION_Y = 'py-16 sm:py-20 lg:py-24';
export const CONTAINER = 'max-w-6xl mx-auto px-4 sm:px-6 lg:px-8';

const FOCUS = 'focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70 focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-main)]';

export const BTN_PRIMARY =
  `inline-flex items-center justify-center gap-2 rounded-xl px-6 py-3 text-[0.95rem] font-semibold text-white bg-[var(--primary)] hover:bg-[#3b63e6] active:translate-y-px transition-colors duration-200 shadow-[0_8px_24px_-10px_rgba(var(--primary-rgb),0.7)] ${FOCUS}`;

export const BTN_SECONDARY =
  `inline-flex items-center justify-center gap-2 rounded-xl px-6 py-3 text-[0.95rem] font-semibold text-white border border-white/15 hover:border-white/30 hover:bg-white/[0.04] transition-colors duration-200 ${FOCUS}`;

export const CARD = 'rounded-2xl border border-white/[0.08] bg-white/[0.025]';

/** Smoothly scroll to a section on the current page. Returns false if it isn't here. */
export const scrollToSection = (id) => {
  const el = document.getElementById(id);
  if (!el) return false;
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  return true;
};
