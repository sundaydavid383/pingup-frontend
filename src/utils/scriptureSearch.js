// Scripture search engine (pure JS, no DOM) — used by the search worker and testable in Node.
//
// Given the KJV JSON ([{ abbrev, name, chapters: [[verse, ...], ...] }]) it builds:
//   • a verse list with clean display text
//   • an inverted index (word → verse ids)
//   • a reference map (book|chapter|verse → id)
// and ranks verses for free-text or spoken queries.

import { cleanKjvText } from "./kjvText.js";

// ---------- text normalisation ----------
export const normalize = (s) =>
  String(s || "")
    .toLowerCase()
    .replace(/[‘’']/g, "") // god's → gods (same on both sides)
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

export const tokenize = (s) => (s ? normalize(s).split(" ").filter(Boolean) : []);

// Common words that carry little meaning on their own. They still count
// for phrase matching (word order), just not for "which verse is this about".
const STOP_WORDS = new Set(
  ("a an and are as at be but by for from had has have he her him his i in into is it its me my " +
    "of on or our she so that the their them then there they this to was we were what when which " +
    "who will with you your ye thee thou thy unto shall not all upon also").split(" ")
);

// Strip KJV markup: "{was}" (translator-supplied words) → "was",
// "{firmament: Heb. expansion}" (notes) → removed.
// Delegates to the shared parser, which also handles nested/unbalanced braces
// and epistle subscriptions («…»).
export const cleanVerseText = (raw) => cleanKjvText(raw);

// ---------- index ----------
export function buildIndex(bible) {
  const verses = [];
  const refMap = new Map(); // "abbrev|ch|v" → id
  const chapterCount = new Map(); // abbrev → number of chapters
  const books = []; // ordered abbrevs
  const index = new Map(); // token → Int32Array of ids (built below)
  const tmp = new Map();

  for (const book of bible) {
    books.push(book.abbrev);
    chapterCount.set(book.abbrev, book.chapters.length);
    book.chapters.forEach((chapter, ci) => {
      chapter.forEach((raw, vi) => {
        const text = cleanVerseText(raw);
        if (!text) return;
        const id = verses.length;
        const tokens = tokenize(text);
        verses.push({
          id,
          book: book.abbrev,
          bookName: book.name,
          chapter: ci + 1,
          verse: vi + 1,
          text,
          tokens,
        });
        refMap.set(`${book.abbrev}|${ci + 1}|${vi + 1}`, id);
        for (const t of new Set(tokens)) {
          let list = tmp.get(t);
          if (!list) tmp.set(t, (list = []));
          list.push(id);
        }
      });
    });
  }
  for (const [t, list] of tmp) index.set(t, Int32Array.from(list));

  return { verses, refMap, chapterCount, books, index, vocab: [...index.keys()] };
}

// ---------- fuzzy word matching (speech mistakes) ----------
function editDistanceWithin(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      cur.push(v);
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}

// Expand a query word to itself plus close spellings that exist in the Bible.
function expandToken(token, idx) {
  const out = [];
  if (idx.index.has(token)) out.push({ word: token, weight: 1 });
  if (token.length < 4) return out; // short words: exact only
  const max = token.length >= 7 ? 2 : 1;
  for (const w of idx.vocab) {
    if (w === token || w[0] !== token[0]) continue;
    const d = editDistanceWithin(token, w, max);
    if (d <= max) out.push({ word: w, weight: d === 1 ? 0.75 : 0.55 });
  }
  return out;
}

const idf = (idx, word) => {
  const df = idx.index.get(word)?.length || 0;
  return Math.log(1 + idx.verses.length / (1 + df));
};

// Longest run of consecutive query words found in the same order in the verse.
function longestInOrderRun(queryTokens, verseTokens) {
  let best = 0;
  for (let i = 0; i < verseTokens.length; i++) {
    for (let q = 0; q < queryTokens.length; q++) {
      let k = 0;
      while (
        i + k < verseTokens.length &&
        q + k < queryTokens.length &&
        verseTokens[i + k] === queryTokens[q + k]
      ) {
        k++;
      }
      if (k > best) best = k;
    }
  }
  return best;
}

/**
 * Rank verses for a free-text query.
 * @returns {Array} up to `limit` verses (without tokens), best first, each with `score`.
 */
export function searchVerses(idx, query, { limit = 5 } = {}) {
  const all = tokenize(query);
  if (!all.length) return [];
  let content = [...new Set(all.filter((t) => !STOP_WORDS.has(t)))];
  if (!content.length) content = [...new Set(all)]; // e.g. "jesus wept" is fine, "i am that i am" needs stop words

  // Each content word contributes its idf once per verse (best spelling variant wins).
  const scores = new Map(); // id → { sum, hits }
  let maxPossible = 0;
  for (const token of content) {
    const variants = expandToken(token, idx);
    if (!variants.length) continue;
    maxPossible += idf(idx, variants[0].word) * variants[0].weight || 0;
    const seen = new Map();
    for (const { word, weight } of variants) {
      const w = idf(idx, word) * weight;
      for (const id of idx.index.get(word)) {
        if ((seen.get(id) || 0) < w) seen.set(id, w);
      }
    }
    for (const [id, w] of seen) {
      const s = scores.get(id) || { sum: 0, hits: 0 };
      s.sum += w;
      s.hits += 1;
      scores.set(id, s);
    }
  }
  if (!scores.size) return [];

  // Pre-rank on word overlap, then do the more expensive phrase check on the best few hundred.
  const pre = [...scores.entries()]
    .map(([id, s]) => ({ id, base: s.sum + 0.5 * s.hits }))
    .sort((a, b) => b.base - a.base)
    .slice(0, 400);

  const ranked = pre.map(({ id, base }) => {
    const v = idx.verses[id];
    const run = longestInOrderRun(all, v.tokens);
    const phrase = run >= 2 ? run * run * 0.6 : 0;
    const coverage = scores.get(id).hits / content.length;
    // Gentle preference for verses that are not far longer than the query.
    const lengthPenalty = Math.max(0, v.tokens.length - all.length * 3) * 0.01;
    return { id, score: base * (0.5 + coverage) + phrase - lengthPenalty };
  });
  ranked.sort((a, b) => b.score - a.score);

  const top = ranked[0]?.score || 0;
  if (top <= 0 || (maxPossible && top < maxPossible * 0.25 && ranked[0].score < 2)) return [];
  return ranked
    .filter((r) => r.score >= top * 0.45)
    .slice(0, limit)
    .map((r) => toResult(idx.verses[r.id], r.score));
}

export const toResult = (v, score) => ({
  id: v.id,
  book: v.book,
  bookName: v.bookName,
  chapter: v.chapter,
  verse: v.verse,
  text: v.text,
  ...(score !== undefined ? { score: Math.round(score * 100) / 100 } : {}),
});

export function getVerse(idx, book, chapter, verse) {
  const id = idx.refMap.get(`${book}|${chapter}|${verse}`);
  return id === undefined ? null : toResult(idx.verses[id]);
}

/** All verses of a chapter, optionally limited to [from, to]. */
export function getPassage(idx, book, chapter, from = 1, to = Infinity) {
  const out = [];
  for (let v = from; v <= to; v++) {
    const id = idx.refMap.get(`${book}|${chapter}|${v}`);
    if (id === undefined) break;
    out.push(toResult(idx.verses[id]));
  }
  return out;
}

/** Next/previous verse, crossing chapter and book boundaries. */
export function stepVerse(idx, book, chapter, verse, delta) {
  const id = idx.refMap.get(`${book}|${chapter}|${verse}`);
  if (id === undefined) return null;
  const next = idx.verses[id + delta];
  return next ? toResult(next) : null;
}

/** First verse of the next/previous chapter. */
export function stepChapter(idx, book, chapter, delta) {
  const target = chapter + delta;
  if (target >= 1 && target <= (idx.chapterCount.get(book) || 0)) return { book, chapter: target };
  const bi = idx.books.indexOf(book) + (delta > 0 ? 1 : -1);
  if (bi < 0 || bi >= idx.books.length) return null;
  const nb = idx.books[bi];
  return { book: nb, chapter: delta > 0 ? 1 : idx.chapterCount.get(nb) };
}
