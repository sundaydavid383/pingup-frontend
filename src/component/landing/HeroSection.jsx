import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { ArrowDown, Users } from 'lucide-react';
import ParallaxArt from './ParallaxArt';
import HeroPhones from './HeroPhones';
import { BTN_PRIMARY, BTN_SECONDARY, DISPLAY_FONT, scrollToSection } from './landingStyles';

export const formatCount = (n) => {
  if (n >= 1000) return `${Math.floor(n / 1000)}k+`;
  if (n >= 100) return `${Math.floor(n / 100) * 100}+`;
  if (n >= 20) return `${Math.floor(n / 10) * 10}+`;
  return String(n);
};

// Only shows a member count once the server returns a real number.
export const useMemberCount = () => {
  const [count, setCount] = useState(null);
  useEffect(() => {
    let alive = true;
    axios
      .get(`${import.meta.env.VITE_SERVER}api/user/total-users`)
      .then((res) => {
        if (alive && res.data?.success && res.data.totalUsers > 0) setCount(res.data.totalUsers);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  return count;
};

const HeroSection = ({ onAuthClick }) => {
  const members = useMemberCount();

  return (
    <section className="relative -mt-16 pt-16 overflow-hidden bg-[linear-gradient(180deg,#131d3a_0%,var(--bg-main)_100%)]">
      {/* single soft glow */}
      <div className="pointer-events-none absolute -top-40 left-1/2 -translate-x-1/2 w-[48rem] max-w-[140vw] h-[32rem] rounded-full blur-[120px] bg-[rgba(var(--primary-rgb),0.22)]" />

      <div className="relative max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20 lg:py-24">
        <div className="grid lg:grid-cols-[1.15fr_0.85fr] items-center gap-12">
          <div className="text-center lg:text-left max-w-2xl mx-auto lg:mx-0 hero-in">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] mb-6">
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--gold)]" />
              A faith community built on follow-through
            </span>

            <h1
              className="text-[2.35rem] leading-[1.1] sm:text-5xl lg:text-[3.6rem] lg:leading-[1.06] text-white text-balance"
              style={DISPLAY_FONT}
            >
              More than just friends —{' '}
              <span className="italic text-[var(--hover-dark)]">truly connect.</span>
            </h1>

            <p className="mt-5 text-base sm:text-lg text-[var(--text-secondary)] leading-relaxed max-w-xl mx-auto lg:mx-0">
              Find any verse just by speaking it, share what God is teaching you, message and call your friends,
              and keep your growth goals with people who check in on you.
            </p>

            <div className="mt-8 flex flex-col sm:flex-row gap-3 justify-center lg:justify-start">
              <button type="button" onClick={() => onAuthClick?.('signup')} className={`${BTN_PRIMARY} w-full sm:w-auto px-7`}>
                Join free
              </button>
              <button type="button" onClick={() => scrollToSection('features')} className={`${BTN_SECONDARY} w-full sm:w-auto`}>
                Explore features
                <ArrowDown size={16} />
              </button>
            </div>

            <p className="mt-6 flex flex-wrap items-center justify-center lg:justify-start gap-x-4 gap-y-2 text-sm text-[var(--text-muted)]">
              {members && (
                <span className="inline-flex items-center gap-1.5">
                  <Users size={15} className="text-[var(--gold)]" />
                  <span className="text-[var(--text-secondary)]">{formatCount(members)} members</span>
                </span>
              )}
              <span>Free to join</span>
              <span aria-hidden="true">·</span>
              <span>King James Bible</span>
              <span aria-hidden="true">·</span>
              <span>Works on any phone</span>
            </p>
          </div>

          <div className="w-full max-w-[22rem] sm:max-w-[26rem] lg:max-w-none mx-auto hero-in hero-in-late">
            <ParallaxArt label="A hand typing on a phone while a large phone behind it mirrors the words and shows the verse, chat reply or check-in they lead to">
              <HeroPhones />
            </ParallaxArt>
          </div>
        </div>
      </div>

      <style>{`
        .hero-in { animation: heroIn .6s cubic-bezier(.22,1,.36,1) both; }
        .hero-in-late { animation-delay: .15s; }
        @keyframes heroIn { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: none; } }
        @media (prefers-reduced-motion: reduce) { .hero-in { animation: none; } }
      `}</style>
    </section>
  );
};

export default HeroSection;
