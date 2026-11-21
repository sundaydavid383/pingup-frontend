import React from 'react';
import { CARD, CONTAINER, DISPLAY_FONT, SECTION_Y } from './landingStyles';

const PROBLEMS = [
  {
    title: 'Endless scrolling without purpose',
    description: 'Most feeds are built to keep you scrolling, not to help you grow.',
  },
  {
    title: 'Distractions everywhere',
    description: 'Finding faith-focused content on secular platforms is tiring and hit-or-miss.',
  },
  {
    title: 'Community is hard to find',
    description: 'Believers who share your values are scattered across a dozen different apps.',
  },
];

const ProblemSection = () => (
  <section className={`${SECTION_Y} bg-[var(--bg-main)]`}>
    <div className={CONTAINER}>
      <div className="text-center max-w-2xl mx-auto mb-10 sm:mb-14">
        <h2 className="text-[1.75rem] sm:text-4xl leading-tight text-white" style={DISPLAY_FONT}>
          Social media feeds the mind.
        </h2>
        <p className="mt-2 text-xl sm:text-2xl italic text-[var(--text-secondary)]" style={DISPLAY_FONT}>
          But what feeds the spirit?
        </p>
      </div>

      <div className="grid gap-4 sm:gap-5 md:grid-cols-3">
        {PROBLEMS.map((p, i) => (
          <div key={p.title} className={`${CARD} p-6 sm:p-7`}>
            <span className="text-sm font-semibold text-[var(--text-muted)] tabular-nums">0{i + 1}</span>
            <h3 className="mt-3 text-lg font-semibold text-white">{p.title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">{p.description}</p>
          </div>
        ))}
      </div>
    </div>
  </section>
);

export default ProblemSection;
