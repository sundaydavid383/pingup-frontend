// Runs the scripture index off the main thread. Loading + indexing the
// 4.5 MB KJV takes ~1s, which would otherwise freeze the page.
import bible from "../data/en_kjv.json";
import {
  buildIndex,
  searchVerses,
  getPassage,
  stepVerse,
  stepChapter,
} from "../utils/scriptureSearch";

const idx = buildIndex(bible);
self.postMessage({ type: "ready" });

const handlers = {
  search: ({ query, limit }) => searchVerses(idx, query, { limit }),
  passage: ({ book, chapter, from, to }) => getPassage(idx, book, chapter, from, to),
  step: ({ book, chapter, verse, delta }) => stepVerse(idx, book, chapter, verse, delta),
  chapterStep: ({ book, chapter, delta }) => {
    const target = stepChapter(idx, book, chapter, delta);
    return target ? getPassage(idx, target.book, target.chapter) : [];
  },
};

self.onmessage = (e) => {
  const { id, type, payload } = e.data || {};
  try {
    const handler = handlers[type];
    if (!handler) throw new Error(`Unknown request: ${type}`);
    self.postMessage({ id, ok: true, result: handler(payload || {}) });
  } catch (err) {
    self.postMessage({ id, ok: false, error: err.message });
  }
};
