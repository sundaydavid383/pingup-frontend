import React from 'react';
import { Heart, MessageCircle, Share2, ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { BTN_SECONDARY, CARD, CONTAINER, DISPLAY_FONT, SECTION_Y } from './landingStyles';
import { SectionHeader } from './LandingUI';

const POSTS = [
  {
    name: 'Sunday D.',
    handle: '@sunday_dev',
    time: 'Example',
    tone: 'from-[#2f5bd8] to-[#809cf0]',
    scripture: 'Commit thy way unto the LORD; trust also in him; and he shall bring it to pass.',
    reference: 'Psalm 37:5',
    reflection: "Trusting the process isn't always easy, but knowing God is at the helm changes everything.",
  },
  {
    name: 'Blessing O.',
    handle: '@blessing_o',
    time: 'Example',
    tone: 'from-sky-500 to-blue-500',
    reflection:
      'Day 7 of my morning prayer goal 🎉 The daily check-in keeps me honest — and my friends here keep asking how it’s going.',
  },
  {
    name: 'Andrew Y.',
    handle: '@andrew_y',
    time: 'Example',
    tone: 'from-blue-500 to-blue-700',
    scripture: 'And the peace of God, which passeth all understanding, shall keep your hearts and minds through Christ Jesus.',
    reference: 'Philippians 4:7',
    reflection: "In a busy week, I'm leaning into this promise. Peace comes from His presence, not our circumstances.",
  },
];

const initials = (name) =>
  name
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2);

const STAT_ICONS = [
  { Icon: Heart, label: 'likes' },
  { Icon: MessageCircle, label: 'comments' },
  { Icon: Share2, label: 'shares' },
];

const CommunityPreview = () => (
  <section id="community" className={`${SECTION_Y} scroll-mt-16 bg-[var(--bg-main)]`}>
    <div className={CONTAINER}>
      <SectionHeader
        eyebrow="Community"
        title="Built for believers, by believers"
        subtitle="Here's the kind of thing members share — scripture, honest reflections and progress on their goals."
      />

      <div className="grid gap-4 sm:gap-5 md:grid-cols-2 lg:grid-cols-3">
        {POSTS.map((post, idx) => (
          <article
            key={post.handle}
            className={`${CARD} flex flex-col p-5 sm:p-6 ${idx === 2 ? 'md:hidden lg:flex' : ''}`}
          >
            <header className="flex items-center gap-3">
              <span
                className={`w-10 h-10 flex-shrink-0 rounded-full bg-gradient-to-br ${post.tone} flex items-center justify-center text-sm font-semibold text-white`}
                aria-hidden="true"
              >
                {initials(post.name)}
              </span>
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-white truncate">{post.name}</h3>
                <p className="text-xs text-[var(--text-muted)] truncate">
                  {post.handle} · {post.time}
                </p>
              </div>
            </header>

            {post.scripture && (
              <blockquote className="mt-4 rounded-xl border-l-2 border-[var(--primary)] bg-[var(--story-surface)] px-4 py-3">
                <p className="text-[0.95rem] italic leading-relaxed text-white/85" style={DISPLAY_FONT}>
                  "{post.scripture}"
                </p>
                <footer className="mt-2 text-xs font-semibold uppercase tracking-wider text-[var(--hover-dark)]">
                  {post.reference}
                </footer>
              </blockquote>
            )}

            <p className="mt-4 text-sm leading-relaxed text-[var(--text-secondary)] flex-1">{post.reflection}</p>

            <div className="mt-5 pt-4 border-t border-white/[0.06] flex gap-5 text-[var(--text-muted)]" aria-hidden="true">
              {STAT_ICONS.map(({ Icon, label }) => (
                <span key={label} className="inline-flex items-center gap-1.5 text-sm capitalize">
                  <Icon size={16} />
                  {label.replace(/s$/, "")}
                </span>
              ))}
            </div>
          </article>
        ))}
      </div>

      <div className="mt-10 sm:mt-12 text-center">
        <Link to="/community" className={`${BTN_SECONDARY} w-full sm:w-auto`}>
          How the community works
          <ArrowRight size={16} />
        </Link>
      </div>
    </div>
  </section>
);

export default CommunityPreview;
