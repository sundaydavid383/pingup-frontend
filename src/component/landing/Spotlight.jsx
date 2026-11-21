import React from "react";
import { Check } from "lucide-react";
import ParallaxArt, { Reveal } from "./ParallaxArt";
import { BTN_PRIMARY, CONTAINER, DISPLAY_FONT, SECTION_Y } from "./landingStyles";
import { Eyebrow } from "./LandingUI";
import { ChatScene, GrowthScene, VoiceScene } from "./illustrations";

/** Text on one side, a parallax illustration on the other. */
export function Spotlight({ id, eyebrow, title, accent, text, points = [], art, artLabel, reverse = false, cta, glow = "primary" }) {
  return (
    <section id={id} className={`${SECTION_Y} scroll-mt-16 relative overflow-hidden bg-[var(--bg-main)]`}>
      <div
        className={`pointer-events-none absolute top-1/2 ${reverse ? "left-0" : "right-0"} -translate-y-1/2 w-[36rem] max-w-full h-[28rem] rounded-full blur-[120px] ${
          glow === "gold" ? "bg-[rgba(223,190,61,0.10)]" : "bg-[rgba(var(--primary-rgb),0.12)]"
        }`}
      />
      <div className={`${CONTAINER} relative grid lg:grid-cols-2 gap-10 lg:gap-16 items-center`}>
        <Reveal className={`text-center lg:text-left ${reverse ? "lg:order-2" : ""}`}>
          <Eyebrow>{eyebrow}</Eyebrow>
          <h2 className="text-[1.75rem] sm:text-4xl lg:text-[2.75rem] leading-tight text-white text-balance" style={DISPLAY_FONT}>
            {title} {accent && <span className="italic text-[var(--hover-dark)]">{accent}</span>}
          </h2>
          <p className="mt-4 text-base sm:text-lg text-[var(--text-secondary)] leading-relaxed max-w-xl mx-auto lg:mx-0">{text}</p>
          {points.length > 0 && (
            <ul className="mt-6 space-y-2.5 max-w-xl mx-auto lg:mx-0 text-left">
              {points.map((p) => (
                <li key={p} className="flex gap-3 text-[0.95rem] text-[var(--text-secondary)]">
                  <span className="mt-0.5 flex-shrink-0 w-5 h-5 rounded-full bg-[rgba(var(--primary-rgb),0.18)] text-[var(--hover-dark)] flex items-center justify-center">
                    <Check size={13} strokeWidth={3} />
                  </span>
                  {p}
                </li>
              ))}
            </ul>
          )}
          {cta}
        </Reveal>
        <div className={`w-full max-w-[30rem] mx-auto ${reverse ? "lg:order-1" : ""}`}>
          <ParallaxArt label={artLabel}>{art}</ParallaxArt>
        </div>
      </div>
    </section>
  );
}

export const VoiceSpotlight = ({ onAuthClick }) => (
  <Spotlight
    id="bible"
    eyebrow="Hands-free Bible search"
    title="Can't remember the verse?"
    accent="Just say it."
    text="Tap the mic once and talk. Say the words you remember, a reference like “Psalm 23”, or “next” — SpringsCircle finds it in the King James Bible, reads it aloud, and keeps listening until you say “stop”."
    points={[
      "Works with half-remembered words and paraphrases",
      "References like “Luke 8 from 4 to 6” or “Matthew 5 vs 8”",
      "The full KJV reader with read-aloud, chapter by chapter",
    ]}
    art={<VoiceScene />}
    artLabel="A microphone listening and the verse Psalm 23:1 appearing"
    cta={
      <button type="button" onClick={() => onAuthClick?.("signup")} className={`${BTN_PRIMARY} mt-8 w-full sm:w-auto`}>
        Try voice search free
      </button>
    }
  />
);

export const ChatSpotlight = () => (
  <Spotlight
    id="connect"
    reverse
    glow="gold"
    eyebrow="Messages & calls"
    title="Stay close to the people"
    accent="who pray for you."
    text="Real-time messages with the friends you make here — and voice or video calls when typing isn't enough. You'll be notified of messages and calls even when the app is closed."
    points={[
      "Voice notes, replies, edits and read receipts",
      "Voice and video calls straight from a chat",
      "Block, mute and report — you stay in control",
    ]}
    art={<ChatScene />}
    artLabel="A chat conversation with a voice note beside a video call"
  />
);

export const GrowthSpotlight = () => (
  <Spotlight
    id="grow"
    eyebrow="Accountability"
    title="Growth that sticks,"
    accent="one day at a time."
    text="When you join, pick what you want to grow in — spiritual growth, your studies, fitness, leadership or personal discipline. Each day you get small, clear steps and a quick check-in, so growth becomes a habit, not a mood."
    points={[
      "Goals you choose, not a one-size-fits-all plan",
      "A short daily check-in and reflection",
      "Reminders that nudge you back on track",
    ]}
    art={<GrowthScene />}
    artLabel="A path up a mountain with a daily check-in list and a 7-day streak"
  />
);
