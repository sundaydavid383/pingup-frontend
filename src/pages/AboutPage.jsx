import React, { useState } from 'react';
import { Compass, Sprout, HeartHandshake, BookOpen, Mic, MessageCircle, Target, UserPlus, Video, CircleDashed, BellRing } from 'lucide-react';
import LandingNavbar from '../component/landing/LandingNavbar';
import LandingFooter from '../component/landing/Footer';
import AuthModal from '../component/landing/AuthModal';
import ParallaxArt, { Reveal } from '../component/landing/ParallaxArt';
import { GrowthScene } from '../component/landing/illustrations';
import HeroPhones from '../component/landing/HeroPhones';
import { BTN_PRIMARY, CARD, CONTAINER, DISPLAY_FONT, SECTION_Y } from '../component/landing/landingStyles';
import { Eyebrow, SectionHeader } from '../component/landing/LandingUI';

const PILLARS = [
  { icon: BookOpen, title: 'Rooted in the Word', text: 'Scripture sits at the centre of the app — easy to find by voice, easy to read, easy to share.' },
  { icon: HeartHandshake, title: 'Real connection', text: 'Friends who pray for you and talk to you, not just an audience that scrolls past.' },
  { icon: Sprout, title: 'Follow-through', text: 'Faith grows in small daily steps. We help you take them, and help others notice when you do.' },
];

const BUILT = [
  { icon: Mic, text: 'Hands-free voice Bible search (KJV) that reads verses aloud' },
  { icon: BookOpen, text: 'The complete King James Bible reader with read-aloud' },
  { icon: MessageCircle, text: 'A faith feed with photos, videos, YouTube and voice notes' },
  { icon: CircleDashed, text: '24-hour stories with replies' },
  { icon: Video, text: 'Real-time messages, voice notes, voice & video calls' },
  { icon: Target, text: 'Personal growth goals with daily check-ins' },
  { icon: UserPlus, text: '“People you may know” that explains every suggestion' },
  { icon: BellRing, text: 'Installable app with message & call notifications' },
];

const AboutPage = () => {
  const [authMode, setAuthMode] = useState(null);

  return (
    <div className="bg-[var(--bg-main)] text-white min-h-screen overflow-x-clip">
      {authMode && <AuthModal mode={authMode} onClose={() => setAuthMode(null)} />}
      <LandingNavbar onAuthClick={(tab = 'login') => setAuthMode(tab)} />

      <main>
        {/* Hero */}
        <section className="relative -mt-16 pt-16 overflow-hidden bg-[linear-gradient(180deg,#131d3a_0%,var(--bg-main)_100%)]">
          <div className="pointer-events-none absolute -top-40 left-1/2 -translate-x-1/2 w-[48rem] max-w-[140vw] h-[32rem] rounded-full blur-[120px] bg-[rgba(223,190,61,0.14)]" />
          <div className={`${CONTAINER} relative py-14 sm:py-20 grid lg:grid-cols-2 gap-10 lg:gap-14 items-center`}>
            <Reveal className="text-center lg:text-left">
              <Eyebrow>About SpringsCircle</Eyebrow>
              <h1 className="text-[2.3rem] leading-[1.1] sm:text-5xl text-white text-balance" style={DISPLAY_FONT}>
                Social media feeds the mind. <span className="italic text-[var(--hover-dark)]">We built something for the spirit.</span>
              </h1>
              <p className="mt-5 text-base sm:text-lg text-[var(--text-secondary)] leading-relaxed max-w-xl mx-auto lg:mx-0">
                SpringsCircle began with the Newsprings Youth community and a simple question: what if the app you open
                every day helped you grow closer to God and to each other, instead of just keeping you scrolling?
              </p>
            </Reveal>
            <div className="w-full max-w-[22rem] sm:max-w-[28rem] mx-auto">
              <ParallaxArt label="A hand typing on a phone while a large phone behind it mirrors the words">
                <HeroPhones />
              </ParallaxArt>
            </div>
          </div>
        </section>

        {/* Mission */}
        <section className={`${SECTION_Y} bg-[var(--bg-main)]`}>
          <div className={CONTAINER}>
            <Reveal className="max-w-3xl mx-auto text-center">
              <Compass size={28} className="mx-auto text-[var(--gold)]" />
              <p className="mt-5 text-2xl sm:text-3xl leading-snug text-white text-balance" style={DISPLAY_FONT}>
                Our mission is to help young believers stay <span className="italic text-[var(--hover-dark)]">rooted in scripture</span>,
                <span className="italic text-[var(--hover-dark)]"> connected to each other</span>, and
                <span className="italic text-[var(--hover-dark)]"> accountable</span> to the people they're becoming.
              </p>
            </Reveal>

            <div className="mt-14 grid gap-4 sm:gap-5 md:grid-cols-3">
              {PILLARS.map(({ icon: Icon, title, text }, i) => (
                <Reveal key={title} delay={i * 90} className={`${CARD} p-6 sm:p-7`}>
                  <span className="inline-flex w-11 h-11 items-center justify-center rounded-xl bg-[rgba(223,190,61,0.12)] text-[var(--gold)]">
                    <Icon size={20} />
                  </span>
                  <h3 className="mt-5 text-lg font-semibold text-white">{title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">{text}</p>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* What's built */}
        <section className={`${SECTION_Y} bg-[var(--bg-main)] border-y border-white/[0.06]`}>
          <div className={`${CONTAINER} grid lg:grid-cols-2 gap-10 lg:gap-16 items-center`}>
            <div className="w-full max-w-[30rem] mx-auto order-2 lg:order-1">
              <ParallaxArt label="A path up a mountain with a daily check-in list">
                <GrowthScene />
              </ParallaxArt>
            </div>
            <Reveal className="order-1 lg:order-2">
              <SectionHeader
                center={false}
                className="!mb-6"
                eyebrow="What we've built"
                title="Everything here works today"
                subtitle="No placeholders — these are the tools members use every day."
              />
              <ul className="grid gap-3">
                {BUILT.map(({ icon: Icon, text }) => (
                  <li key={text} className="flex items-center gap-3 text-[0.95rem] text-[var(--text-secondary)]">
                    <span className="flex-shrink-0 w-8 h-8 rounded-lg bg-[rgba(var(--primary-rgb),0.16)] text-[var(--hover-dark)] flex items-center justify-center">
                      <Icon size={16} />
                    </span>
                    {text}
                  </li>
                ))}
              </ul>
            </Reveal>
          </div>
        </section>

        {/* Scripture + CTA */}
        <section className={`${SECTION_Y} bg-[var(--bg-main)]`}>
          <Reveal className={`${CONTAINER} text-center max-w-3xl`}>
            <p className="text-xl sm:text-2xl italic leading-relaxed text-white/90 text-balance" style={DISPLAY_FONT}>
              “And let us consider one another to provoke unto love and to good works.”
            </p>
            <p className="mt-3 text-xs font-bold uppercase tracking-[0.18em] text-[var(--gold)]">Hebrews 10:24</p>
            <button type="button" onClick={() => setAuthMode('signup')} className={`${BTN_PRIMARY} mt-10 w-full sm:w-auto px-8`}>
              Join SpringsCircle — free
            </button>
          </Reveal>
        </section>
      </main>

      <LandingFooter />
    </div>
  );
};

export default AboutPage;
