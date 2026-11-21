import React, { useEffect, useState } from "react";
import "./heroPhones.css";

// Hero illustration: a hand typing on a phone, and a large phone behind it
// that mirrors every keystroke — then shows what SpringsCircle does with it.
// Layers carry a depth (--d) and are moved by ParallaxArt / useParallax.

const SCENES = [
  {
    app: "search",
    title: "Scripture search",
    typed: "peace that passeth understanding",
    ref: "PHILIPPIANS 4:7 · KJV",
    verse: "And the peace of God, which passeth all understanding, shall keep your hearts and minds through Christ Jesus.",
  },
  {
    app: "chat",
    title: "Grace A.",
    typed: "Praying for you today 🙏",
    incoming: "Exam tomorrow… I'm so nervous 😟",
    reply: "Amen! That means so much ❤️",
  },
  {
    app: "checkin",
    title: "Today's check-in",
    typed: "Prayed before class ✅",
    goal: "Spiritual growth",
  },
];

const TYPE_MS = 75;       // per character
const HOLD_TYPED_MS = 450; // pause before "sending"
const RESULT_MS = 3600;    // how long the result stays

function useTypingCycle() {
  const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const [scene, setScene] = useState(0);
  const [count, setCount] = useState(reduce ? Array.from(SCENES[0].typed).length : 0);
  const [phase, setPhase] = useState(reduce ? "result" : "typing");

  useEffect(() => {
    if (reduce) return;
    const chars = Array.from(SCENES[scene].typed);
    let t;
    if (phase === "typing") {
      if (count < chars.length) t = setTimeout(() => setCount((c) => c + 1), TYPE_MS + (chars[count] === " " ? 40 : 0));
      else t = setTimeout(() => setPhase("result"), HOLD_TYPED_MS);
    } else {
      t = setTimeout(() => {
        setScene((s) => (s + 1) % SCENES.length);
        setCount(0);
        setPhase("typing");
      }, RESULT_MS);
    }
    return () => clearTimeout(t);
  }, [scene, count, phase, reduce]);

  const s = SCENES[scene];
  const text = Array.from(s.typed).slice(0, count).join("");
  return { s, text, phase, typing: phase === "typing" && count < Array.from(s.typed).length, count };
}

const KEY_ROWS = [10, 9, 7];

/* ── The phone in the hand (small, front) ─────────────────────────────── */
function SmallPhone({ s, text, phase, typing, count }) {
  const lit = typing ? count % 26 : -1;
  return (
    <div className="hp-small">
      <div className="hp-small-screen">
        <div className="hp-small-bar"><span className="hp-dot" /> {s.title}</div>
        <div className="hp-small-body">
          <span className="hp-sk" style={{ width: "70%" }} />
          <span className="hp-sk" style={{ width: "45%" }} />
          <span className="hp-sk hp-sk-card" />
          <span className="hp-sk" style={{ width: "60%" }} />
        </div>
        <div className={`hp-small-input ${phase === "result" ? "is-sent" : ""}`}>
          <span className="hp-small-text">{text}{phase === "typing" && <i className="hp-caret" />}</span>
          <span className="hp-send">➤</span>
        </div>
        <div className="hp-keys" aria-hidden="true">
          {KEY_ROWS.map((n, r) => (
            <div key={r} className="hp-keyrow">
              {Array.from({ length: n }).map((_, k) => {
                const idx = KEY_ROWS.slice(0, r).reduce((a, b) => a + b, 0) + k;
                return <span key={k} className={`hp-key ${idx === lit ? "is-lit" : ""}`} />;
              })}
            </div>
          ))}
          <div className="hp-keyrow"><span className="hp-key hp-space" /></div>
        </div>
      </div>
    </div>
  );
}

/* ── The big phone — the reflection ───────────────────────────────────── */
function BigPhone({ s, text, phase }) {
  const done = phase === "result";
  return (
    <div className="hp-big">
      <div className="hp-big-screen">
        <div className="hp-glare" />
        <div className="hp-big-bar">
          <span className={`hp-avatar ${s.app}`}>{s.app === "chat" ? "G" : s.app === "search" ? "✦" : "✓"}</span>
          <span>
            <b>{s.title}</b>
            <small>{done ? (s.app === "chat" ? "Online" : "SpringsCircle") : "Live from your phone…"}</small>
          </span>
        </div>

        {s.app === "search" && (
          <div className="hp-big-body" key="search">
            <div className="hp-big-field">
              <span className="hp-mag">⌕</span>
              <span className="hp-mirror">{text}{!done && <i className="hp-caret" />}</span>
            </div>
            {done ? (
              <div className="hp-verse">
                <span className="hp-ref">{s.ref}</span>
                <p>{s.verse}</p>
                <span className="hp-listen">▶ Listen</span>
              </div>
            ) : (
              <div className="hp-searching">
                <span /><span /><span />
              </div>
            )}
          </div>
        )}

        {s.app === "chat" && (
          <div className="hp-big-body hp-chat" key="chat">
            <div className="hp-bubble in">{s.incoming}</div>
            {done && <div className="hp-bubble out">{s.typed}<em>✓✓ Seen</em></div>}
            {done && <div className="hp-bubble in hp-late">{s.reply}</div>}
            <div className="hp-composer">
              <span className="hp-mirror">{done ? "" : text}{!done && <i className="hp-caret" />}</span>
            </div>
          </div>
        )}

        {s.app === "checkin" && (
          <div className="hp-big-body" key="checkin">
            <div className="hp-goal">
              <span className="hp-goal-tag">{s.goal}</span>
              <div className="hp-goal-row"><span className="hp-check on">✓</span> Morning prayer</div>
              <div className="hp-goal-row"><span className="hp-check on">✓</span> Read Psalm 23</div>
              <div className="hp-goal-row"><span className={`hp-check ${done ? "on" : ""}`}>{done ? "✓" : ""}</span> Note for today</div>
            </div>
            <div className="hp-note"><span className="hp-mirror">{text}{!done && <i className="hp-caret" />}</span></div>
            {done && (
              <div className="hp-streak">
                <span className="hp-flame">🔥</span>
                <span><b>7 days</b><small>Your circle will cheer you on</small></span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/* ── The hand (drawn behind and in front of the small phone) ─────────── */
const SKIN = "#9a6343";
const SKIN_LIGHT = "#b47a55";
const SKIN_DARK = "#7a4a30";

const HandBack = () => (
  <svg className="hp-hand hp-hand-back" viewBox="0 0 100 200" aria-hidden="true">
    {/* palm cradling the phone, wrist and sleeve */}
    <path d={`M8 128 C6 150 18 170 34 178 L36 200 L78 200 L80 176 C96 164 102 140 98 118 Z`} fill={SKIN} />
    <path d="M20 160 C34 172 62 174 84 160" stroke={SKIN_DARK} strokeOpacity=".35" strokeWidth="2" fill="none" />
    <rect x="30" y="182" width="54" height="22" rx="6" fill="#2b3a66" />
    <rect x="30" y="182" width="54" height="4" fill="#dfbe3d" />
  </svg>
);

const HandFront = ({ tapping }) => (
  <svg className="hp-hand hp-hand-front" viewBox="0 0 100 200" aria-hidden="true">
    {/* fingertips curling round the left edge */}
    {[104, 120, 136].map((y, i) => (
      <g key={y}>
        <rect x="2" y={y} width="15" height="13" rx="6.5" fill={i === 1 ? SKIN_LIGHT : SKIN} />
        <rect x="11" y={y + 3} width="5" height="7" rx="2.5" fill="#e9c2a6" opacity=".7" />
      </g>
    ))}
    {/* the right edge of the palm */}
    <path d="M90 106 C99 112 100 140 96 152 L90 150 Z" fill={SKIN_DARK} />
    {/* thumb reaching over the keyboard */}
    <g className={`hp-thumb ${tapping ? "is-tapping" : ""}`}>
      <path d="M99 160 C92 150 82 142 70 136" stroke={SKIN} strokeWidth="17" strokeLinecap="round" fill="none" />
      <path d="M99 160 C92 150 82 142 70 136" stroke={SKIN_LIGHT} strokeWidth="6" strokeLinecap="round" fill="none" opacity=".45" transform="translate(-1 -3)" />
      <ellipse cx="67" cy="134" rx="5" ry="3.6" fill="#e9c2a6" transform="rotate(-25 67 134)" />
    </g>
  </svg>
);

/* ── The light stream carrying the words between the phones ──────────── */
const Stream = ({ active }) => (
  <svg className={`hp-stream ${active ? "is-active" : ""}`} viewBox="0 0 520 480" preserveAspectRatio="none" aria-hidden="true">
    <defs>
      <linearGradient id="hp-beam" x1="0" y1="1" x2="1" y2="0">
        <stop offset="0" stopColor="#dfbe3d" stopOpacity="0" />
        <stop offset=".35" stopColor="#dfbe3d" stopOpacity=".8" />
        <stop offset="1" stopColor="#809cf0" stopOpacity=".9" />
      </linearGradient>
    </defs>
    <path id="hp-path" d="M120 318 C150 210 230 170 300 196" fill="none" stroke="url(#hp-beam)" strokeWidth="2.5" strokeDasharray="2 10" strokeLinecap="round" className="hp-dash" />
    {[0, 0.6, 1.2].map((delay) => (
      <circle key={delay} r="3.5" fill="#fff">
        <animateMotion dur="1.8s" begin={`${delay}s`} repeatCount="indefinite" path="M120 318 C150 210 230 170 300 196" />
        <animate attributeName="opacity" values="0;1;0" dur="1.8s" begin={`${delay}s`} repeatCount="indefinite" />
      </circle>
    ))}
  </svg>
);

export default function HeroPhones() {
  const { s, text, phase, typing, count } = useTypingCycle();
  return (
    <div className="hp-scene">
      {/* far: glow, orbit rings, stars */}
      <div className="plx hp-layer" style={{ "--d": -14 }}>
        <div className="hp-glow" />
        <div className="hp-orbit hp-orbit-1" />
        <div className="hp-orbit hp-orbit-2" />
        {[[8, 10], [92, 8], [96, 60], [30, 4], [70, 96], [4, 70]].map(([x, y], i) => (
          <span key={i} className={`hp-star ${i % 2 ? "late" : ""}`} style={{ left: `${x}%`, top: `${y}%` }} />
        ))}
      </div>

      {/* the reflection */}
      <div className="plx hp-layer" style={{ "--d": -4 }}>
        <BigPhone s={s} text={text} phase={phase} />
      </div>

      {/* words travelling */}
      <div className="plx hp-layer" style={{ "--d": 8 }}>
        <Stream active={typing} />
      </div>

      {/* the hand and its phone */}
      <div className="plx hp-layer" style={{ "--d": 24 }}>
        <div className="hp-handset">
          <HandBack />
          <SmallPhone s={s} text={text} phase={phase} typing={typing} count={count} />
          <HandFront tapping={typing} />
        </div>
      </div>

      {/* nearest sparkles */}
      <div className="plx hp-layer" style={{ "--d": 38 }}>
        <span className="hp-sparkle" style={{ left: "40%", top: "8%" }}>✦</span>
        <span className="hp-sparkle late" style={{ left: "94%", top: "80%" }}>✦</span>
        <span className="hp-sparkle small" style={{ left: "2%", top: "34%" }}>✦</span>
      </div>
    </div>
  );
}
