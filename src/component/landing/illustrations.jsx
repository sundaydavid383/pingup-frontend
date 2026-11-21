import React from "react";

// Original layered illustrations for the public pages.
// Each <g className="plx" style={{ "--d": N }}> is a depth layer moved by
// ParallaxArt (bigger N = closer to the viewer, negative = far behind).
// Colours follow the app: navy, primary blue, soft blue, gold.

const C = {
  navy: "#0f172a",
  navy2: "#1a294a",
  blue: "#3055d1",
  blueSoft: "#809cf0",
  sky: "#8fd3f4",
  gold: "#dfbe3d",
  goldDeep: "#b8892b",
  cream: "#fbf6e9",
  ink: "#24304f",
  violet: "#7c6cf0",
};

const L = (d) => ({ "--d": d });

const Star = ({ x, y, r = 2, late }) => (
  <circle className={`plx-twinkle ${late ? "late" : ""}`} cx={x} cy={y} r={r} fill="#fff" />
);
const Sparkle = ({ x, y, s = 1, color = C.gold }) => (
  <path
    transform={`translate(${x} ${y}) scale(${s})`}
    d="M0 -10 C1.5 -2 2 -1.5 10 0 C2 1.5 1.5 2 0 10 C-1.5 2 -2 1.5 -10 0 C-2 -1.5 -1.5 -2 0 -10Z"
    fill={color}
  />
);
const Lines = ({ x, y, w, n = 3, gap = 9, color = "#cbd3e6", last = 0.6 }) => (
  <g>
    {Array.from({ length: n }).map((_, i) => (
      <rect key={i} x={x} y={y + i * gap} width={i === n - 1 ? w * last : w} height="4" rx="2" fill={color} />
    ))}
  </g>
);

/* ── Voice: speak, and the verse appears ──────────────────────────────── */
export const VoiceScene = () => (
  <svg viewBox="0 0 480 420" fill="none">
    <defs>
      <radialGradient id="vs-glow" cx="50%" cy="50%" r="50%">
        <stop offset="0" stopColor={C.blue} stopOpacity=".5" />
        <stop offset="1" stopColor={C.blue} stopOpacity="0" />
      </radialGradient>
      <linearGradient id="vs-mic" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#4d72ec" />
        <stop offset="1" stopColor="#22389e" />
      </linearGradient>
    </defs>
    <g className="plx" style={L(-10)}>
      <circle cx="170" cy="200" r="170" fill="url(#vs-glow)" />
      <Star x={60} y={60} /><Star x={430} y={80} late /><Star x={30} y={330} r={1.5} late /><Star x={300} y={30} r={1.4} />
    </g>

    {/* sound waves */}
    <g className="plx" style={L(4)}>
      <circle className="plx-wave" cx="170" cy="190" r="70" stroke={C.blueSoft} strokeWidth="2" />
      <circle className="plx-wave d2" cx="170" cy="190" r="70" stroke={C.blueSoft} strokeWidth="2" />
      <circle className="plx-wave d3" cx="170" cy="190" r="70" stroke={C.blueSoft} strokeWidth="2" />
    </g>

    {/* the mic */}
    <g className="plx" style={L(14)}>
      <circle cx="170" cy="190" r="72" fill="url(#vs-mic)" />
      <circle cx="170" cy="190" r="72" stroke="#fff" strokeOpacity=".7" strokeWidth="6" />
      <rect x="152" y="146" width="36" height="58" rx="18" fill="#fff" />
      <path d="M138 188 a32 32 0 0 0 64 0 M170 220 v18 M154 238 h32" stroke="#fff" strokeWidth="6" strokeLinecap="round" />
    </g>

    {/* what was heard + the verse found */}
    <g className="plx" style={L(30)}>
      <g className="plx-float">
        <rect x="250" y="60" width="200" height="62" rx="18" fill="#1d2a4f" stroke="#3a4d80" />
        <g transform="translate(268 76)">
          {[10, 22, 30, 16, 26, 12, 20, 28, 14].map((h, i) => (
            <rect key={i} className="plx-bar" style={{ animationDelay: `${i * 90}ms` }} x={i * 7} y={30 - h} width="4" height={h} rx="2" fill={C.blueSoft} />
          ))}
        </g>
        <text x="342" y="98" fill="#fff" fontFamily="Fraunces, Georgia, serif" fontStyle="italic" fontSize="14">“the Lord is…”</text>
      </g>
      <g className="plx-float late">
        <rect x="236" y="240" width="226" height="138" rx="20" fill={C.cream} />
        <rect x="236" y="258" width="4" height="102" rx="2" fill={C.gold} />
        <text x="258" y="272" fill={C.goldDeep} fontFamily="system-ui, sans-serif" fontWeight="800" fontSize="11" letterSpacing="1.6">PSALM 23:1</text>
        <text x="258" y="300" fill={C.ink} fontFamily="Fraunces, Georgia, serif" fontSize="16">The LORD is my</text>
        <text x="258" y="322" fill={C.ink} fontFamily="Fraunces, Georgia, serif" fontSize="16">shepherd; I shall</text>
        <text x="258" y="344" fill={C.ink} fontFamily="Fraunces, Georgia, serif" fontSize="16">not want.</text>
        <circle cx="430" cy="270" r="13" fill={C.gold} />
        <path d="M426 263 l10 7 l-10 7 z" fill="#fff" />
      </g>
      <Sparkle x={236} y={196} s={0.9} />
      <Sparkle x={70} y={300} s={0.7} color={C.sky} />
    </g>
  </svg>
);

/* ── Chat & calls ─────────────────────────────────────────────────────── */
export const ChatScene = () => (
  <svg viewBox="0 0 480 420" fill="none">
    <defs>
      <radialGradient id="cs-glow" cx="50%" cy="50%" r="50%">
        <stop offset="0" stopColor={C.violet} stopOpacity=".35" />
        <stop offset="1" stopColor={C.violet} stopOpacity="0" />
      </radialGradient>
      <linearGradient id="cs-phone" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#1f2d55" />
        <stop offset="1" stopColor="#121c38" />
      </linearGradient>
      <linearGradient id="cs-video" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#3a5ad8" />
        <stop offset="1" stopColor="#6d4fd4" />
      </linearGradient>
    </defs>
    <g className="plx" style={L(-10)}>
      <circle cx="220" cy="210" r="190" fill="url(#cs-glow)" />
      <Star x={50} y={70} /><Star x={440} y={60} late /><Star x={460} y={330} r={1.5} />
    </g>

    {/* phone with a conversation */}
    <g className="plx" style={L(8)}>
      <rect x="60" y="40" width="200" height="350" rx="34" fill="url(#cs-phone)" stroke="#3a4d80" strokeWidth="3" />
      <rect x="125" y="54" width="70" height="10" rx="5" fill="#0b1226" />
      <path d="M80 104 h120 a14 14 0 0 1 14 14 v20 a14 14 0 0 1 -14 14 h-120 a14 14 0 0 1 -14 -14 v-20 a14 14 0 0 1 14 -14z" fill="#2b3a66" />
      <Lines x={84} y={118} w={100} n={2} gap={11} color="#a9b5d6" last={0.55} />
      <path d="M120 170 h120 a14 14 0 0 1 14 14 v20 a14 14 0 0 1 -14 14 h-120 a14 14 0 0 1 -14 -14 v-20 a14 14 0 0 1 14 -14z" fill={C.blue} />
      <Lines x={124} y={184} w={100} n={2} gap={11} color="#dfe7ff" last={0.7} />
      <text x="214" y="232" fill={C.sky} fontFamily="system-ui, sans-serif" fontSize="10" fontWeight="700">✓✓ Seen</text>
      {/* voice note */}
      <path d="M80 248 h130 a14 14 0 0 1 14 14 v14 a14 14 0 0 1 -14 14 h-130 a14 14 0 0 1 -14 -14 v-14 a14 14 0 0 1 14 -14z" fill="#2b3a66" />
      <circle cx="88" cy="269" r="10" fill={C.blueSoft} />
      <path d="M85 264 l8 5 l-8 5 z" fill="#1a294a" />
      <g transform="translate(106 258)">
        {[8, 16, 12, 20, 10, 18, 14, 22, 9, 15, 11].map((h, i) => (
          <rect key={i} className="plx-bar" style={{ animationDelay: `${i * 80}ms` }} x={i * 9} y={22 - h} width="4" height={h} rx="2" fill={C.blueSoft} />
        ))}
      </g>
      <rect x="76" y="340" width="168" height="30" rx="15" fill="#0f1830" stroke="#2b3a66" />
      <circle cx="226" cy="355" r="11" fill={C.blue} />
    </g>

    {/* video call */}
    <g className="plx" style={L(26)}>
      <g className="plx-float">
        <rect x="252" y="96" width="196" height="150" rx="22" fill="url(#cs-video)" />
        <circle cx="350" cy="152" r="26" fill="#f3d9c2" />
        <path d="M300 240 a50 46 0 0 1 100 0 z" fill="#f3d9c2" />
        <rect x="392" y="108" width="44" height="56" rx="10" fill="#1a294a" stroke="#fff" strokeOpacity=".6" />
        <circle cx="414" cy="130" r="9" fill="#d7b49a" />
        <path d="M400 160 a14 13 0 0 1 28 0 z" fill="#d7b49a" />
        <circle cx="320" cy="270" r="18" fill="#ef4444" />
        <path d="M311 272 q9 -8 18 0" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" />
        <circle cx="380" cy="270" r="18" fill="#22c55e" />
        <path d="M373 265 q2 10 14 12" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" />
      </g>
    </g>
    <g className="plx" style={L(38)}>
      <g className="plx-float late">
        <rect x="282" y="318" width="150" height="46" rx="23" fill="#fff" />
        <circle cx="306" cy="341" r="11" fill="#ff5d73" />
        <path d="M306 347 l-6 -6 a4 4 0 0 1 6 -5 a4 4 0 0 1 6 5 z" fill="#fff" />
        <text x="324" y="346" fill={C.ink} fontFamily="system-ui, sans-serif" fontWeight="700" fontSize="13">Typing…</text>
      </g>
      <Sparkle x={258} y={66} s={0.9} />
      <Sparkle x={36} y={250} s={0.6} color={C.sky} />
    </g>
  </svg>
);

/* ── Growth: a path up the mountain, one check-in at a time ──────────── */
export const GrowthScene = () => (
  <svg viewBox="0 0 480 420" fill="none">
    <defs>
      <linearGradient id="gs-sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#1b2a55" />
        <stop offset="1" stopColor="#3a3f73" />
      </linearGradient>
      <radialGradient id="gs-sun" cx="50%" cy="50%" r="50%">
        <stop offset="0" stopColor={C.gold} />
        <stop offset=".5" stopColor={C.gold} stopOpacity=".5" />
        <stop offset="1" stopColor={C.gold} stopOpacity="0" />
      </radialGradient>
      <linearGradient id="gs-mtn" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#4f63b8" />
        <stop offset="1" stopColor="#24306b" />
      </linearGradient>
      <clipPath id="gs-clip"><rect x="20" y="30" width="440" height="330" rx="36" /></clipPath>
    </defs>
    <g clipPath="url(#gs-clip)">
      <rect x="20" y="30" width="440" height="330" fill="url(#gs-sky)" />
      <g className="plx" style={L(-8)}>
        <circle cx="330" cy="150" r="90" fill="url(#gs-sun)" />
        <Star x={70} y={70} /><Star x={140} y={110} r={1.4} late /><Star x={420} y={70} late />
      </g>
      <g className="plx" style={L(2)}>
        <path d="M0 300 L120 170 L200 250 L290 120 L400 260 L480 200 L480 380 L0 380 Z" fill="#2c3a7a" opacity=".8" />
      </g>
      <g className="plx" style={L(10)}>
        <path d="M0 360 L150 200 L250 300 L330 230 L480 360 Z" fill="url(#gs-mtn)" />
        <path d="M70 356 C120 330 170 320 190 290 C210 262 240 280 262 262 C282 246 300 248 318 236" stroke={C.cream} strokeWidth="3.5" strokeDasharray="2 9" strokeLinecap="round" />
        <g>
          <circle cx="120" cy="333" r="8" fill={C.gold} />
          <circle cx="190" cy="290" r="8" fill={C.gold} />
          <circle cx="262" cy="262" r="8" fill={C.cream} stroke={C.gold} strokeWidth="3" />
          <path d="M318 236 v-40" stroke={C.cream} strokeWidth="3" />
          <path d="M318 196 l26 9 l-26 9 z" fill={C.gold} />
        </g>
      </g>
    </g>

    {/* today's check-in card */}
    <g className="plx" style={L(26)}>
      <g className="plx-float">
        <rect x="8" y="58" width="190" height="150" rx="20" fill="#fff" />
        <text x="28" y="88" fill={C.ink} fontFamily="system-ui, sans-serif" fontWeight="800" fontSize="13">Today's check-in</text>
        {[["Morning prayer", true], ["Read Psalm 23", true], ["Encourage a friend", false]].map(([t, done], i) => (
          <g key={t} transform={`translate(28 ${106 + i * 30})`}>
            <rect width="18" height="18" rx="6" fill={done ? "#22a05a" : "#fff"} stroke={done ? "#22a05a" : "#c7cede"} strokeWidth="2" />
            {done && <path d="M4.5 9.5 l3 3 l6 -7" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />}
            <text x="28" y="13.5" fill={done ? "#7a8199" : C.ink} fontFamily="system-ui, sans-serif" fontSize="12.5" textDecoration={done ? "line-through" : "none"}>{t}</text>
          </g>
        ))}
      </g>
    </g>

    {/* streak flame */}
    <g className="plx" style={L(38)}>
      <g className="plx-float late">
        <rect x="372" y="300" width="100" height="74" rx="22" fill="#fff" />
        <path d="M400 356 c-12 -6 -12 -22 -2 -32 c0 8 4 10 7 10 c-2 -10 4 -18 10 -22 c-1 10 10 14 10 28 c0 10 -8 18 -18 18 c-3 0 -5 -1 -7 -2z" fill="#ff8a3d" />
        <path d="M405 358 c-5 -4 -4 -12 2 -16 c0 5 4 6 6 4 c2 6 4 8 2 12 c-2 2 -6 2 -10 0z" fill={C.gold} />
        <text x="432" y="336" fill={C.ink} fontFamily="Fraunces, Georgia, serif" fontWeight="600" fontSize="22">7</text>
        <text x="432" y="354" fill="#7a8199" fontFamily="system-ui, sans-serif" fontWeight="700" fontSize="9" letterSpacing="1">DAYS</text>
      </g>
      <Sparkle x={210} y={46} s={0.9} />
      <Sparkle x={460} y={260} s={0.6} color={C.sky} />
    </g>
  </svg>
);

/* ── Community: people gathered in a circle around the light ─────────── */
const Person = ({ x, y, color, s = 1 }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}>
    <circle cx="0" cy="-16" r="13" fill={color} />
    <path d="M-22 22 a22 24 0 0 1 44 0 z" fill={color} />
  </g>
);

export const CommunityScene = () => {
  const ring = [
    { a: -90, c: "#809cf0" }, { a: -30, c: "#f2b880" }, { a: 30, c: "#7c6cf0" },
    { a: 90, c: "#5fc8a0" }, { a: 150, c: "#ff8fa3" }, { a: 210, c: "#8fd3f4" },
  ].map((p) => ({ ...p, x: 240 + Math.cos((p.a * Math.PI) / 180) * 140, y: 210 + Math.sin((p.a * Math.PI) / 180) * 130 }));
  return (
    <svg viewBox="0 0 480 430" fill="none">
      <defs>
        <radialGradient id="cm-center" cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#fff" />
          <stop offset=".25" stopColor={C.gold} stopOpacity=".9" />
          <stop offset="1" stopColor={C.gold} stopOpacity="0" />
        </radialGradient>
        <radialGradient id="cm-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor={C.blue} stopOpacity=".35" />
          <stop offset="1" stopColor={C.blue} stopOpacity="0" />
        </radialGradient>
      </defs>
      <g className="plx" style={L(-10)}>
        <circle cx="240" cy="215" r="210" fill="url(#cm-glow)" />
        <circle cx="240" cy="215" r="170" stroke="#3a4d80" strokeDasharray="3 8" />
        <circle cx="240" cy="215" r="110" stroke="#3a4d80" strokeDasharray="3 8" />
        <Star x={40} y={60} /><Star x={450} y={50} late /><Star x={460} y={380} r={1.5} /><Star x={20} y={360} r={1.5} late />
      </g>
      <g className="plx" style={L(4)}>
        {ring.map((p, i) => (
          <line key={i} x1="240" y1="215" x2={p.x} y2={p.y} stroke={C.blueSoft} strokeOpacity=".35" strokeWidth="2" />
        ))}
        {ring.map((p, i) => {
          const q = ring[(i + 1) % ring.length];
          return <line key={`r${i}`} x1={p.x} y1={p.y} x2={q.x} y2={q.y} stroke={C.blueSoft} strokeOpacity=".18" strokeWidth="2" />;
        })}
        <circle cx="240" cy="215" r="62" fill="url(#cm-center)" />
        <path d="M240 190 v50 M222 207 h36" stroke="#fff" strokeWidth="6" strokeLinecap="round" opacity=".95" />
      </g>
      <g className="plx" style={L(18)}>
        {ring.map((p, i) => (
          <g key={i} className={`plx-float ${i % 2 ? "late" : ""} ${i % 3 === 0 ? "slow" : ""}`}>
            <circle cx={p.x} cy={p.y} r="36" fill="#1a294a" stroke={p.c} strokeOpacity=".7" strokeWidth="3" />
            <Person x={p.x} y={p.y + 4} color={p.c} s={0.8} />
          </g>
        ))}
      </g>
      <g className="plx" style={L(34)}>
        <g className="plx-float">
          <rect x="300" y="24" width="150" height="40" rx="20" fill="#fff" />
          <text x="318" y="49" fill={C.ink} fontFamily="system-ui, sans-serif" fontWeight="700" fontSize="13">3 mutual friends</text>
        </g>
        <g className="plx-float late">
          <rect x="24" y="360" width="128" height="40" rx="20" fill={C.blue} />
          <text x="44" y="385" fill="#fff" fontFamily="system-ui, sans-serif" fontWeight="700" fontSize="13">Near you 📍</text>
        </g>
        <Sparkle x={70} y={120} s={0.8} />
        <Sparkle x={420} y={300} s={0.7} color={C.sky} />
      </g>
    </svg>
  );
};
