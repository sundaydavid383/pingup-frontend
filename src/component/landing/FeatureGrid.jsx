import React from 'react';
import { BookOpen, Mic, MessageCircle, Video, CircleDashed, Target, UserPlus, BellRing } from 'lucide-react';
import { CARD, CONTAINER, SECTION_Y } from './landingStyles';
import { SectionHeader } from './LandingUI';
import { Reveal } from './ParallaxArt';

// Everything listed here exists in the app today.
const FEATURES = [
  { icon: MessageCircle, title: 'Faith feed', description: 'Share reflections and scripture with photos, videos, YouTube links or voice notes. Like, comment and share.' },
  { icon: CircleDashed, title: 'Stories', description: 'Post a moment that lasts 24 hours, and reply to the stories of the people you follow.' },
  { icon: Mic, title: 'Hands-free verse search', description: 'Speak a verse or a reference — it finds it in the KJV and reads it aloud.' },
  { icon: BookOpen, title: 'Bible reader', description: 'The complete King James Bible, chapter by chapter, with read-aloud.' },
  { icon: Target, title: 'Accountability goals', description: 'Pick what you want to grow in and check in each day with simple steps.' },
  { icon: Video, title: 'Messages & calls', description: 'Real-time chat with voice notes and read receipts, plus voice and video calls.' },
  { icon: UserPlus, title: 'People you may know', description: 'Suggestions from mutual friends, shared interests, your church role and your city.' },
  { icon: BellRing, title: 'Never miss a moment', description: 'Install it like an app and get notified of messages, calls and replies.' },
];

const FeatureGrid = () => (
  <section id="features" className={`${SECTION_Y} scroll-mt-16 bg-[var(--bg-main)]`}>
    <div className={CONTAINER}>
      <SectionHeader
        eyebrow="What's inside"
        title="One place for your faith, your friends and your growth"
        subtitle="Every feature below is live in SpringsCircle today."
      />

      <div className="grid gap-4 sm:gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {FEATURES.map(({ icon: Icon, title, description }, i) => (
          <Reveal
            key={title}
            delay={(i % 4) * 70}
            className={`${CARD} flex sm:block gap-4 p-5 sm:p-6 transition-colors duration-200 hover:border-[rgba(var(--primary-rgb),0.4)] hover:bg-white/[0.04]`}
          >
            <span className="inline-flex flex-shrink-0 w-11 h-11 items-center justify-center rounded-xl bg-[rgba(var(--primary-rgb),0.16)] text-[var(--hover-dark)] ring-1 ring-inset ring-[rgba(var(--primary-rgb),0.3)]">
              <Icon size={20} />
            </span>
            <div>
              <h3 className="sm:mt-5 text-base sm:text-lg font-semibold text-white">{title}</h3>
              <p className="mt-1 sm:mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">{description}</p>
            </div>
          </Reveal>
        ))}
      </div>
    </div>
  </section>
);

export default FeatureGrid;
