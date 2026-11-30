import { useState, useEffect, useRef, useCallback } from "react";

const KEY = "chat_drafts_v1";
const MAX_DRAFTS = 40;

/* Drafts live in one localStorage entry rather than a key per chat, so
   switching conversations costs a single read and the store cannot grow
   without bound. */
const readAll = () => {
  try {
    const raw = localStorage.getItem(KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
};

const writeAll = (drafts) => {
  try {
    // Keep the most recently touched drafts only.
    const entries = Object.entries(drafts)
      .filter(([, v]) => v?.text)
      .sort((a, b) => (b[1].at || 0) - (a[1].at || 0))
      .slice(0, MAX_DRAFTS);
    localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // Non-critical.
  }
};

/**
 * Keeps what you typed when you switch conversations and come back —
 * previously the text was simply discarded.
 *
 * The draft is held in React state for responsiveness and flushed to
 * storage on a short debounce, plus immediately on unmount and on
 * pagehide (so a closed tab or a backgrounded phone does not lose it).
 */
export default function useChatDraft(conversationId) {
  const [draft, setDraft] = useState("");
  const draftRef = useRef("");
  const idRef = useRef(conversationId);

  // Load this conversation's draft, and flush the previous one.
  useEffect(() => {
    const previousId = idRef.current;
    if (previousId && previousId !== conversationId) {
      const all = readAll();
      if (draftRef.current.trim()) {
        all[previousId] = { text: draftRef.current, at: Date.now() };
      } else {
        delete all[previousId];
      }
      writeAll(all);
    }

    idRef.current = conversationId;
    const next = conversationId ? readAll()[conversationId]?.text || "" : "";
    draftRef.current = next;
    setDraft(next);
  }, [conversationId]);

  // Debounced persist while typing.
  useEffect(() => {
    if (!conversationId) return undefined;
    const timer = setTimeout(() => {
      const all = readAll();
      if (draft.trim()) all[conversationId] = { text: draft, at: Date.now() };
      else delete all[conversationId];
      writeAll(all);
    }, 500);
    return () => clearTimeout(timer);
  }, [draft, conversationId]);

  const update = useCallback((value) => {
    draftRef.current = value;
    setDraft(value);
  }, []);

  const clear = useCallback(() => {
    draftRef.current = "";
    setDraft("");
    const id = idRef.current;
    if (!id) return;
    const all = readAll();
    delete all[id];
    writeAll(all);
  }, []);

  // A closing tab or a backgrounded app gets no unmount, so flush here too.
  useEffect(() => {
    const flush = () => {
      const id = idRef.current;
      if (!id) return;
      const all = readAll();
      if (draftRef.current.trim()) all[id] = { text: draftRef.current, at: Date.now() };
      else delete all[id];
      writeAll(all);
    };
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, []);

  return { draft, setDraft: update, clearDraft: clear };
}
