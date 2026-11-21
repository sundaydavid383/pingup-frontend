import React, { useState } from 'react';
import {
  PenLine, CircleDashed, Send, UserPlus, MessageCircle, Target,
  ShieldCheck, EyeOff, Ban, Flag, MoonStar, Users, MapPin, Sparkles, HeartHandshake,
} from 'lucide-react';
import LandingNavbar from '../component/landing/LandingNavbar';
import LandingFooter from '../component/landing/Footer';
import AuthModal from '../component/landing/AuthModal';
import ParallaxArt, { Reveal } from '../component/landing/ParallaxArt';
import { CommunityScene } from '../component/landing/illustrations';
import { useMemberCount, formatCount } from '../component/landing/HeroSection';
import { BTN_PRIMARY, BTN_SECONDARY, CARD, CONTAINER, DISPLAY_FONT, SECTION_Y } from '../component/landing/landingStyles';
import { SectionHeader } from '../component/landing/LandingUI';

// Only what members can actually do in the app today.
const ACTIVITIES = [
  { icon: PenLine, title: 'Share what God is teaching you', text: 'Post reflections and scripture with photos, videos, YouTube links or a voice note. Add #hashtags and @mention friends.' },
  { icon: CircleDashed, title: 'Stories for the everyday', text: 'Share a moment that disappears after 24 hours — and reply to the stories of people you follow.' },
  { icon: Send, title: 'Encourage each other', text: 'Like, comment, or send a post straight to a friend with a personal note when it reminds you of them.' },
  { icon: UserPlus, title: 'Find your people', text: 'Follow and connect with members. Suggestions show why: mutual friends, shared interests, your city or church role.' },
  { icon: MessageCircle, title: 'Talk directly', text: 'Private, real-time messages with voice notes — and voice or video calls when you need to hear each other.' },
  { icon: Target, title: 'Grow together', text: 'Keep daily goals for spiritual growth, studies, fitness, leadership or discipline — with friends cheering you on.' },
];

// The real reasons shown on "People you may know" cards.
const REASONS = [
  { icon: HeartHandshake, text: 'Follows you' },
  { icon: Users, text: '3 mutual connections' },
  { icon: MapPin, text: 'Near you' },
  { icon: Sparkles, text: '2 shared interests' },
  { icon: UserPlus, text: 'Also a Worship Leader' },
  { icon: MessageCircle, text: 'Engages with your posts' },
];

const SAFETY = [
  { icon: EyeOff, title: 'You choose who sees you', text: 'Set who can see your profile and posts, view your stories, and message or call you — everyone, connections, or no one.' },
  { icon: Ban, title: 'Block and mute', text: 'Block anyone so they can\'t message or call you, and mute a conversation when you need some quiet.' },
  { icon: Flag, title: 'Report & moderation', text: 'Report a person from any chat. Moderators review reports and can remove content or suspend accounts.' },
  { icon: MoonStar, title: 'Quiet hours', text: 'Turn on Do Not Disturb for the hours you rest, and hide your online status or read receipts.' },
];

const GUIDELINES = [
  'Speak the truth in love — disagree kindly.',
  'Share what builds up; leave out what tears down.',
  'Respect privacy: don\'t share other people\'s messages or photos without asking.',
  'If something feels wrong, report it — you\'re never "overreacting".',
];

const CommunityPage = () => {
  const [authMode, setAuthMode] = useState(null);
  const members = useMemberCount();

  return (
    <div className="bg-[var(--bg-main)] text-white min-h-screen overflow-x-clip">
      {authMode && <AuthModal mode={authMode} onClose={() => setAuthMode(null)} />}
      <LandingNavbar onAuthClick={(tab = 'login') => setAuthMode(tab)} />

      <main>
        {/* Hero */}
        <section className="relative -mt-16 pt-16 overflow-hidden bg-[linear-gradient(180deg,#131d3a_0%,var(--bg-main)_100%)]">
          <div className="pointer-events-none absolute -top-40 left-1/2 -translate-x-1/2 w-[48rem] max-w-[140vw] h-[32rem] rounded-full blur-[120px] bg-[rgba(var(--primary-rgb),0.22)]" />
          <div className={`${CONTAINER} relative py-14 sm:py-20 grid lg:grid-cols-2 gap-10 lg:gap-14 items-center`}>
            <Reveal className="text-center lg:text-left">
              <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] mb-6">
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--gold)]" />
                The SpringsCircle community
              </span>
              <h1 className="text-[2.3rem] leading-[1.1] sm:text-5xl text-white text-balance" style={DISPLAY_FONT}>
                A circle that <span className="italic text-[var(--hover-dark)]">grows together.</span>
              </h1>
              <p className="mt-5 text-base sm:text-lg text-[var(--text-secondary)] leading-relaxed max-w-xl mx-auto lg:mx-0">
                Young believers sharing scripture, encouraging each other and keeping one another accountable —
                in a space built for faith, not for endless scrolling.
              </p>
              <div className="mt-8 flex flex-col sm:flex-row gap-3 justify-center lg:justify-start">
                <button type="button" onClick={() => setAuthMode('signup')} className={`${BTN_PRIMARY} w-full sm:w-auto px-7`}>
                  Join the circle — free
                </button>
                <button type="button" onClick={() => setAuthMode('login')} className={`${BTN_SECONDARY} w-full sm:w-auto`}>
                  I already have an account
                </button>
              </div>
              {members && (
                <p className="mt-6 inline-flex items-center gap-2 text-sm text-[var(--text-secondary)]">
                  <Users size={16} className="text-[var(--gold)]" /> {formatCount(members)} members have joined
                </p>
              )}
            </Reveal>
            <div className="w-full max-w-[22rem] sm:max-w-[28rem] mx-auto">
              <ParallaxArt label="People gathered in a circle around a cross of light">
                <CommunityScene />
              </ParallaxArt>
            </div>
          </div>
        </section>

        {/* What happens here */}
        <section className={`${SECTION_Y} bg-[var(--bg-main)]`}>
          <div className={CONTAINER}>
            <SectionHeader eyebrow="Inside the circle" title="What members do here" subtitle="Everything below is part of the app today." />
            <div className="grid gap-4 sm:gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {ACTIVITIES.map(({ icon: Icon, title, text }, i) => (
                <Reveal key={title} delay={(i % 3) * 80} className={`${CARD} p-6 sm:p-7 hover:border-[rgba(var(--primary-rgb),0.4)] transition-colors`}>
                  <span className="inline-flex w-11 h-11 items-center justify-center rounded-xl bg-[rgba(var(--primary-rgb),0.16)] text-[var(--hover-dark)] ring-1 ring-inset ring-[rgba(var(--primary-rgb),0.3)]">
                    <Icon size={20} />
                  </span>
                  <h3 className="mt-5 text-lg font-semibold text-white">{title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">{text}</p>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* How people are matched */}
        <section className={`${SECTION_Y} bg-[var(--bg-main)] border-y border-white/[0.06]`}>
          <div className={`${CONTAINER} grid lg:grid-cols-2 gap-10 lg:gap-16 items-center`}>
            <Reveal className="text-center lg:text-left">
              <SectionHeader
                center={false}
                className="!mb-0 mx-auto lg:mx-0"
                eyebrow="People you may know"
                title="Meet the right people, and know why"
                subtitle="Suggestions come from real connections — who follows you, mutual friends, who engages with your posts, shared interests, your church role and where you live. Every suggestion tells you the reason, and you can dismiss anyone with one tap."
              />
            </Reveal>
            <Reveal delay={120} className="flex flex-wrap gap-3 justify-center lg:justify-start">
              {REASONS.map(({ icon: Icon, text }) => (
                <span key={text} className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-4 py-2.5 text-sm font-medium text-white">
                  <Icon size={16} className="text-[var(--gold)]" /> {text}
                </span>
              ))}
            </Reveal>
          </div>
        </section>

        {/* Safety */}
        <section className={`${SECTION_Y} bg-[var(--bg-main)]`}>
          <div className={CONTAINER}>
            <SectionHeader eyebrow="A safe place" title="You're in control" subtitle="Tools every member has, from the day they join." />
            <div className="grid gap-4 sm:gap-5 sm:grid-cols-2">
              {SAFETY.map(({ icon: Icon, title, text }, i) => (
                <Reveal key={title} delay={(i % 2) * 80} className={`${CARD} flex gap-4 p-6`}>
                  <span className="flex-shrink-0 inline-flex w-11 h-11 items-center justify-center rounded-xl bg-[rgba(223,190,61,0.12)] text-[var(--gold)]">
                    <Icon size={20} />
                  </span>
                  <div>
                    <h3 className="text-base sm:text-lg font-semibold text-white">{title}</h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-[var(--text-secondary)]">{text}</p>
                  </div>
                </Reveal>
              ))}
            </div>

            <Reveal className={`${CARD} mt-8 p-6 sm:p-8`}>
              <div className="flex items-center gap-3 mb-4">
                <ShieldCheck size={22} className="text-[var(--hover-dark)]" />
                <h3 className="text-lg font-semibold text-white">Our community guidelines</h3>
              </div>
              <ul className="grid gap-3 sm:grid-cols-2">
                {GUIDELINES.map((g) => (
                  <li key={g} className="flex gap-3 text-sm leading-relaxed text-[var(--text-secondary)]">
                    <span className="mt-2 w-1.5 h-1.5 flex-shrink-0 rounded-full bg-[var(--gold)]" />
                    {g}
                  </li>
                ))}
              </ul>
              <p className="mt-5 text-sm italic text-[var(--text-muted)]" style={DISPLAY_FONT}>
                “Let all your things be done with charity.” — 1 Corinthians 16:14
              </p>
            </Reveal>
          </div>
        </section>

        {/* CTA */}
        <section className={`${SECTION_Y} bg-[var(--bg-main)]`}>
          <Reveal className={`${CONTAINER} text-center`}>
            <h2 className="text-[1.75rem] sm:text-4xl text-white text-balance" style={DISPLAY_FONT}>
              Your circle is waiting.
            </h2>
            <p className="mt-3 text-[var(--text-secondary)]">Free to join. Takes under a minute.</p>
            <button type="button" onClick={() => setAuthMode('signup')} className={`${BTN_PRIMARY} mt-8 w-full sm:w-auto px-8`}>
              Create your account
            </button>
          </Reveal>
        </section>
      </main>

      <LandingFooter />
    </div>
  );
};

export default CommunityPage;
