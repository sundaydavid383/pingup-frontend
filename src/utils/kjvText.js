// KJV markup parser for data/en_kjv.json.
//
// The source text carries three kinds of markup:
//   {was}                       → words the translators supplied (printed in italics in a KJV).
//                                  These ARE part of the verse and must be kept.
//   {firmament: Heb. expansion} → a translators' margin note. Not verse text.
//   «Written to the Romans…»    → an epistle's closing subscription. Not verse text.
//
// A few verses contain nested or unbalanced braces (Micah 7:12, Hebrews 10:34),
// so this walks the string with a depth counter instead of using a single regex.

const PUNCT_SPACE = /\s+([,.;:?!])/g;

const stripMarkup = (s) => String(s || "").replace(/[{}«»]/g, "").replace(/\s+/g, " ").trim();

/**
 * @returns {{
 *   text: string,                          // clean verse text, supplied words included
 *   segments: {t: string, italic: boolean}[], // same text, split for italic rendering
 *   notes: {term: string, note: string}[],  // translators' margin notes
 *   colophon: string | null                 // epistle subscription, if any
 * }}
 */
export function parseKjvVerse(raw) {
  let s = String(raw || "");
  let colophon = null;

  // Epistle subscriptions: «…»
  s = s.replace(/«([^»]*)»?/g, (_, c) => {
    colophon = stripMarkup(c) || null;
    return " ";
  });

  const segments = [];
  const notes = [];
  let buf = "";

  const push = (t, italic) => {
    if (!t) return;
    const last = segments[segments.length - 1];
    if (last && last.italic === italic) last.t += t;
    else segments.push({ t, italic });
  };

  let i = 0;
  while (i < s.length) {
    const ch = s[i];

    if (ch === "}") { i++; continue; } // stray closing brace

    if (ch !== "{") { buf += ch; i++; continue; }

    // Find the matching close brace
    let depth = 0;
    let j = i;
    for (; j < s.length; j++) {
      if (s[j] === "{") depth++;
      else if (s[j] === "}" && --depth === 0) break;
    }
    let inner = s.slice(i + 1, j);

    // Malformed data: a note closed early with its tail ending in a stray "}"
    // (e.g. Heb 10:34 "{in yourselves...: or, … for} yourselves}") — absorb the tail.
    const flatInner = stripMarkup(inner);
    const isNote = flatInner.includes(":");
    if (isNote && j < s.length) {
      const nextClose = s.indexOf("}", j + 1);
      const nextOpen = s.indexOf("{", j + 1);
      if (nextClose !== -1 && (nextOpen === -1 || nextClose < nextOpen)) {
        inner = s.slice(i + 1, nextClose);
        j = nextClose;
      }
    }

    push(buf, false);
    buf = "";

    if (isNote) {
      const flat = stripMarkup(inner);
      const k = flat.indexOf(":");
      notes.push({
        term: flat.slice(0, k).replace(/\.{3}$/, "…").trim(),
        note: flat.slice(k + 1).trim(),
      });
    } else {
      push(stripMarkup(inner) ? inner.replace(/[{}]/g, "") : "", true);
    }
    i = j + 1;
  }
  push(buf, false);

  // Normalise whitespace across segment boundaries
  const out = [];
  for (const seg of segments) {
    let t = seg.t.replace(/\s+/g, " ");
    const prev = out[out.length - 1];
    if (prev && prev.t.endsWith(" ") && t.startsWith(" ")) t = t.slice(1);
    if (prev && /^\s[,.;:?!]/.test(t)) t = t.slice(1);
    if (prev && /^[,.;:?!]/.test(t) && prev.t.endsWith(" ")) prev.t = prev.t.slice(0, -1);
    t = t.replace(PUNCT_SPACE, "$1");
    if (t) out.push({ t, italic: seg.italic });
  }
  if (out.length) {
    out[0].t = out[0].t.replace(/^\s+/, "");
    out[out.length - 1].t = out[out.length - 1].t.replace(/\s+$/, "");
  }
  const segs = out.filter((x) => x.t);

  return {
    text: segs.map((x) => x.t).join(""),
    segments: segs,
    notes,
    colophon,
  };
}

/** Clean verse text only (supplied words kept, notes/subscriptions removed). */
export const cleanKjvText = (raw) => parseKjvVerse(raw).text;
