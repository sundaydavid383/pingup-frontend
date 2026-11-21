import { DISPLAY_FONT } from "./landingStyles";

export const Eyebrow = ({ children, center = false }) => (
  <p
    className={`mb-3 text-[0.72rem] font-semibold uppercase tracking-[0.2em] text-[var(--hover-dark)] ${
      center ? 'text-center' : ''
    }`}
  >
    {children}
  </p>
);

export const SectionHeader = ({ eyebrow, title, subtitle, center = true, className = '' }) => (
  <div className={`${center ? 'text-center mx-auto' : ''} max-w-2xl mb-10 sm:mb-14 ${className}`}>
    {eyebrow && <Eyebrow center={center}>{eyebrow}</Eyebrow>}
    <h2 className="text-[1.75rem] sm:text-4xl leading-tight text-white text-balance" style={DISPLAY_FONT}>
      {title}
    </h2>
    {subtitle && (
      <p className="mt-3 text-base sm:text-lg text-[var(--text-secondary)] leading-relaxed">{subtitle}</p>
    )}
  </div>
);
