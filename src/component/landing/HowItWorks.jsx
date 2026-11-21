import React from 'react';
import { CONTAINER, DISPLAY_FONT, SECTION_Y } from './landingStyles';
import { SectionHeader } from './LandingUI';

const STEPS = [
  { title: 'Sign up free', description: 'Use your email or continue with Google. It takes under a minute.' },
  { title: 'Choose your goals', description: 'Pick what you want to grow in — spiritual growth, studies, fitness, leadership or discipline.' },
  { title: 'Connect & grow', description: 'Follow people you may know, share in the feed, and check in each day.' },
];

const HowItWorks = () => (
  <section className={`${SECTION_Y} bg-[var(--bg-main)] border-y border-white/[0.06]`}>
    <div className={CONTAINER}>
      <SectionHeader eyebrow="How it works" title="Start in three simple steps" />

      <ol className="grid gap-8 md:grid-cols-3 md:gap-6 relative">
        {/* connector line on desktop */}
        <span
          aria-hidden="true"
          className="hidden md:block absolute top-6 left-[calc(16.66%+1.5rem)] right-[calc(16.66%+1.5rem)] h-px bg-gradient-to-r from-transparent via-[rgba(var(--primary-rgb),0.45)] to-transparent"
        />
        {STEPS.map((s, i) => (
          <li key={s.title} className="relative flex md:flex-col md:items-center md:text-center gap-4 md:gap-0">
            <span
              className="relative flex-shrink-0 w-12 h-12 rounded-full flex items-center justify-center bg-[var(--bg-main)] border border-[rgba(var(--primary-rgb),0.45)] text-lg text-[var(--hover-dark)]"
              style={DISPLAY_FONT}
            >
              {i + 1}
            </span>
            <div className="md:mt-5 max-w-xs">
              <h3 className="text-lg font-semibold text-white">{s.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[var(--text-secondary)]">{s.description}</p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  </section>
);

export default HowItWorks;
