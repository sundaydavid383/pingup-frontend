import React from 'react';
import { ArrowRight } from 'lucide-react';
import { APP_NAME } from '../../constants/appConfig';
import { BTN_PRIMARY, CONTAINER, DISPLAY_FONT, SECTION_Y } from './landingStyles';

// Closing section: the scripture that frames the community, then one clear call to action.
const FinalCTA = ({ onAuthClick }) => (
  <section className={`${SECTION_Y} bg-[var(--bg-main)]`}>
    <div className={CONTAINER}>
      <div className="relative overflow-hidden rounded-3xl border border-[rgba(var(--primary-rgb),0.25)] bg-[linear-gradient(160deg,#17234a_0%,var(--bg-light)_100%)] px-6 py-14 sm:px-12 sm:py-20 text-center">
        <div className="pointer-events-none absolute -top-32 left-1/2 -translate-x-1/2 w-[40rem] max-w-[150%] h-[24rem] rounded-full blur-[110px] bg-[rgba(var(--primary-rgb),0.25)]" />

        <div className="relative max-w-2xl mx-auto">
          <blockquote>
            <p className="text-2xl sm:text-3xl lg:text-[2.4rem] leading-snug text-white text-balance" style={DISPLAY_FONT}>
              "For where two or three are gathered together in my name, there am I in the midst of them."
            </p>
            <footer className="mt-4 text-xs sm:text-sm font-semibold uppercase tracking-[0.18em] text-[var(--hover-dark)]">
              Matthew 18:20
            </footer>
          </blockquote>

          <span className="block mx-auto my-10 w-12 h-px bg-white/15" aria-hidden="true" />

          <h2 className="text-xl sm:text-2xl font-semibold text-white">Ready to grow together?</h2>
          <p className="mt-3 text-[var(--text-secondary)] leading-relaxed">
            On {APP_NAME}, believers connect, pray and grow together every day. It's free to join.
          </p>

          <button type="button" onClick={() => onAuthClick?.('signup')} className={`${BTN_PRIMARY} mt-8 w-full sm:w-auto px-8`}>
            Create free account
            <ArrowRight size={18} />
          </button>
          <p className="mt-4 text-sm text-[var(--text-muted)]">
            Already a member?{' '}
            <button
              type="button"
              onClick={() => onAuthClick?.('login')}
              className="font-medium text-[var(--hover-dark)] hover:text-white underline-offset-4 hover:underline focus:outline-none focus-visible:underline"
            >
              Log in
            </button>
          </p>
        </div>
      </div>
    </div>
  </section>
);

export default FinalCTA;
