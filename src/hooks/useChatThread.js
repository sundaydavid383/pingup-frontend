import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import axiosBase from "../utils/axiosBase";
import { mergeMessages, compareMessages, isTempId } from "../utils/chatFormat";

export const PAGE_SIZE = 50;

/* ── Local cache ───────────────────────────────────────────────────────
   Chat history is cached per conversation so reopening one is instant.
   Writes are debounced and capped, because the previous version wrote the
   entire history to localStorage on every single message.               */
const CACHE_LIMIT = 300;
const historyKey = (id) => `chat_history_${id}`;
const outboxKey = (id) => `pending_messages_${id}`;

const readJSON = (key, fallback) => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
};

const writeJSON = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Quota exceeded — the cache is an optimisation, so dropping it is fine.
  }
};

/**
 * Owns a conversation's message list: first load, cursor pagination,
 * the offline outbox, and every socket event that mutates a message.
 *
 * Replaces roughly 900 lines of interleaved state in ChatBox, and fixes:
 *  • socket handlers re-registering whenever the receiver object changed
 *  • `messages` in the pagination callback's deps, which re-created the
 *    loader (and its scroll listener) on every new message
 *  • deletions and edits never arriving in real time
 */
export default function useChatThread({ userId, chatId, myId, socket, isOnline }) {
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [hasMore, setHasMore] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);

  // Refs the socket handlers read, so the handlers never need to be torn
  // down and rebuilt when these values change.
  const chatIdRef = useRef(chatId);
  const myIdRef = useRef(myId);
  const messagesRef = useRef([]);
  const ownerRef = useRef(userId);
  const loadingOlderRef = useRef(false);
  const cacheRef = useRef([]);

  useEffect(() => { chatIdRef.current = chatId; }, [chatId]);
  useEffect(() => { myIdRef.current = myId; }, [myId]);
  useEffect(() => { messagesRef.current = messages; }, [messages]);

  /* ── Mutators ──────────────────────────────────────────────────────── */

  const applyMessages = useCallback((updater) => {
    setMessages((prev) => {
      const next = typeof updater === "function" ? updater(prev) : updater;
      messagesRef.current = next;
      return next;
    });
  }, []);

  const upsertMessage = useCallback(
    (message) => {
      if (!message?._id) return;
      applyMessages((prev) => {
        // Replace the optimistic copy when the server echoes back its tempId.
        if (message.tempId) {
          const at = prev.findIndex((m) => String(m._id) === String(message.tempId));
          if (at !== -1) {
            const next = [...prev];
            next[at] = { ...next[at], ...message, sending: false, failed: false };
            return next;
          }
        }
        const existing = prev.findIndex((m) => String(m._id) === String(message._id));
        if (existing !== -1) {
          const next = [...prev];
          next[existing] = { ...next[existing], ...message };
          return next;
        }
        // Appending is correct for live messages, but guard the ordering in
        // case one arrives out of sequence after a reconnect.
        const last = prev[prev.length - 1];
        if (!last || compareMessages(last, message) <= 0) return [...prev, message];
        return mergeMessages(prev, [message]);
      });
    },
    [applyMessages]
  );

  const patchMessage = useCallback(
    (id, patch) => {
      applyMessages((prev) => {
        const at = prev.findIndex((m) => String(m._id) === String(id));
        if (at === -1) return prev;
        const next = [...prev];
        next[at] = { ...next[at], ...patch };
        return next;
      });
    },
    [applyMessages]
  );

  const removeMessage = useCallback(
    (id) => {
      applyMessages((prev) => prev.filter((m) => String(m._id) !== String(id)));
    },
    [applyMessages]
  );

  /* ── Outbox (messages typed while offline or that failed) ──────────── */

  const outbox = useMemo(
    () => ({
      read: () => (userId ? readJSON(outboxKey(userId), []) : []),
      put: (message) => {
        if (!userId) return;
        const list = readJSON(outboxKey(userId), []).filter(
          (m) => String(m._id) !== String(message._id)
        );
        list.push(message);
        writeJSON(outboxKey(userId), list);
      },
      drop: (id) => {
        if (!userId) return;
        writeJSON(
          outboxKey(userId),
          readJSON(outboxKey(userId), []).filter((m) => String(m._id) !== String(id))
        );
      },
      replace: (oldId, message) => {
        if (!userId) return;
        const list = readJSON(outboxKey(userId), []).filter(
          (m) => String(m._id) !== String(oldId) && String(m._id) !== String(message._id)
        );
        list.push(message);
        writeJSON(outboxKey(userId), list);
      },
    }),
    [userId]
  );

  /* ── Reconcile the outbox against what the server has ──────────────── */
  const STUCK_MS = 2 * 60 * 1000;

  const reconcileOutbox = useCallback((pending, serverMessages) => {
    const serverIds = new Set(serverMessages.map((m) => String(m._id)));
    const now = Date.now();

    return pending
      .filter((p) => !serverIds.has(String(p._id)))
      .filter((p) => {
        // A message can arrive with a server id we never saw (the response
        // was lost). Match it loosely so it is not shown twice.
        const twin = serverMessages.some(
          (s) =>
            String(s.from_user_id) === String(p.from_user_id) &&
            (s.text || "") === (p.text || "") &&
            s.message_type === p.message_type &&
            Math.abs(new Date(s.createdAt) - new Date(p.createdAt)) < 30_000
        );
        return !twin;
      })
      .map((p) =>
        p.status === "sending" && now - new Date(p.createdAt).getTime() > STUCK_MS
          ? { ...p, status: "failed", failed: true }
          : p
      );
  }, []);

  /* ── Switching conversations: show the cache immediately ───────────── */
  useEffect(() => {
    ownerRef.current = userId || null;
    loadingOlderRef.current = false;
    setLoadingOlder(false);
    setError(null);
    setHasMore(true);

    if (!userId) {
      cacheRef.current = [];
      applyMessages([]);
      setLoading(false);
      return;
    }

    const cached = readJSON(historyKey(userId), []);
    cacheRef.current = Array.isArray(cached) ? mergeMessages(cached) : [];
    applyMessages(cacheRef.current.slice(-PAGE_SIZE));
    // Only block on the network when there is nothing to show.
    setLoading(cacheRef.current.length === 0);
  }, [userId, applyMessages]);

  /* ── Persist the cache, debounced ──────────────────────────────────── */
  useEffect(() => {
    if (!userId || ownerRef.current !== userId || messages.length === 0) return undefined;
    const timer = setTimeout(() => {
      // Never cache optimistic rows: they have no server id, so they would
      // reappear as duplicates on the next load.
      const persistable = mergeMessages(
        cacheRef.current,
        messages.filter((m) => !isTempId(m._id))
      ).slice(-CACHE_LIMIT);
      cacheRef.current = persistable;
      writeJSON(historyKey(userId), persistable);
    }, 400);
    return () => clearTimeout(timer);
  }, [messages, userId]);

  /* ── First page ────────────────────────────────────────────────────── */
  const load = useCallback(async () => {
    if (!userId || !myId) return;
    let alive = true;

    try {
      const { data } = await axiosBase.get("/api/chat/room", {
        params: { user1: myId, user2: userId },
      });
      if (!alive || ownerRef.current !== userId) return;

      const server = Array.isArray(data?.messages) ? data.messages : [];
      const pending = readJSON(outboxKey(userId), []);
      const stillPending = reconcileOutbox(pending, server);
      if (stillPending.length !== pending.length) {
        writeJSON(outboxKey(userId), stillPending);
      }

      // When the server says there is more history, keep the local cache
      // (it may hold older pages). When it does not, the server's answer is
      // authoritative — trust it, so messages deleted elsewhere disappear.
      const merged = data?.hasMore
        ? mergeMessages(cacheRef.current, server, stillPending)
        : mergeMessages(server, stillPending);

      cacheRef.current = merged.filter((m) => !isTempId(m._id));
      setHasMore(Boolean(data?.hasMore));
      applyMessages(merged.slice(-PAGE_SIZE));
      if (merged.length === 0) localStorage.removeItem(historyKey(userId));
      setError(null);
    } catch (err) {
      if (!alive) return;
      console.error("Unable to load conversation:", err);
      // A cached thread is still useful offline, so only surface the error
      // when there is nothing on screen.
      if (messagesRef.current.length === 0) {
        setError(err?.response?.status === 403 ? "forbidden" : "network");
      }
    } finally {
      if (alive) setLoading(false);
    }

    return () => {
      alive = false;
    };
  }, [userId, myId, reconcileOutbox, applyMessages]);

  useEffect(() => {
    let cancelled = false;
    load().then((cleanup) => {
      if (cancelled && typeof cleanup === "function") cleanup();
    });
    return () => {
      cancelled = true;
    };
  }, [load]);

  /* ── Older pages ───────────────────────────────────────────────────────
     Reads from the local cache first (free, instant), then the server.
     Deliberately has no `messages` dependency — it reads messagesRef — so
     the scroll listener that calls it is attached once.                   */
  const loadOlder = useCallback(async () => {
    if (!chatIdRef.current || loadingOlderRef.current) return [];

    const current = messagesRef.current;
    const persisted = current.filter(
      (m) => m?._id && !isTempId(m._id) && Number.isFinite(new Date(m.createdAt).getTime())
    );
    if (persisted.length === 0) return [];

    const oldest = persisted.reduce((a, b) => (compareMessages(b, a) < 0 ? b : a));

    // 1. Anything older already in the cache.
    const fromCache = cacheRef.current
      .filter((m) => !isTempId(m._id) && compareMessages(m, oldest) < 0)
      .slice(-PAGE_SIZE);

    if (fromCache.length > 0) {
      loadingOlderRef.current = true;
      setLoadingOlder(true);
      applyMessages((prev) => mergeMessages(fromCache, prev));
      // Released by the caller's scroll-anchoring effect.
      requestAnimationFrame(() => {
        loadingOlderRef.current = false;
        setLoadingOlder(false);
      });
      return fromCache;
    }

    if (!isOnline || !hasMore) return [];

    loadingOlderRef.current = true;
    setLoadingOlder(true);
    try {
      const { data } = await axiosBase.get(`/api/chat/${chatIdRef.current}/messages`, {
        params: {
          before: new Date(oldest.createdAt).toISOString(),
          beforeId: oldest._id,
          limit: PAGE_SIZE,
        },
      });
      const older = Array.isArray(data?.messages) ? data.messages : [];
      setHasMore(Boolean(data?.hasMore));
      const known = new Set(messagesRef.current.map((m) => String(m._id)));
      const fresh = older.filter((m) => !known.has(String(m._id)));
      if (fresh.length > 0) {
        cacheRef.current = mergeMessages(cacheRef.current, fresh);
        applyMessages((prev) => mergeMessages(fresh, prev));
      }
      return fresh;
    } catch (err) {
      console.error("Unable to load earlier messages:", err);
      return [];
    } finally {
      loadingOlderRef.current = false;
      setLoadingOlder(false);
    }
  }, [hasMore, isOnline, applyMessages]);

  /* ── Load a window around one message (search jump) ──────────────── */
  const loadContext = useCallback(
    async (messageId) => {
      if (!chatIdRef.current) return false;
      try {
        const { data } = await axiosBase.get(
          `/api/chat/${chatIdRef.current}/context/${messageId}`
        );
        const window_ = Array.isArray(data?.messages) ? data.messages : [];
        if (!window_.length) return false;
        cacheRef.current = mergeMessages(cacheRef.current, window_);
        applyMessages((prev) => mergeMessages(prev, window_));
        setHasMore(Boolean(data?.hasMore));
        return true;
      } catch (err) {
        console.error("Unable to load message context:", err);
        return false;
      }
    },
    [applyMessages]
  );

  /* ── Socket events ─────────────────────────────────────────────────────
     Registered once per socket. Everything else is read through refs, so
     a presence update or a receiver refresh no longer tears these down.   */
  useEffect(() => {
    if (!socket) return undefined;

    const mine = (id) => String(id) === String(myIdRef.current);
    const thisChat = (id) =>
      id != null && String(id) === String(chatIdRef.current);

    const onIncoming = (message) => {
      if (!message?._id) return;
      if (!thisChat(message.chatId)) return;
      if (mine(message.from_user_id)) return;
      upsertMessage(message);
    };

    const onAlert = ({ chatId: cid, message }) => {
      if (!message?._id || !thisChat(cid)) return;
      if (mine(message.from_user_id)) return;
      upsertMessage(message);
    };

    // Our own message, echoed back with its real id.
    const onOwnEcho = (message) => {
      if (!message?._id || !thisChat(message.chatId)) return;
      if (!mine(message.from_user_id)) return;
      if (message.tempId) upsertMessage(message);
    };

    const onDelivered = ({ messageId, chatId: cid }) => {
      if (cid && !thisChat(cid)) return;
      patchMessage(messageId, { status: "delivered" });
    };

    const onRead = ({ messageId, chatId: cid }) => {
      if (cid && !thisChat(cid)) return;
      if (messageId) patchMessage(messageId, { status: "seen" });
    };

    // ✅ Deletion and editing are now broadcast by the server and applied
    // here, so both sides stay in step without a refresh.
    const onDeleted = ({ messageId, chatId: cid }) => {
      if (cid && !thisChat(cid)) return;
      patchMessage(messageId, {
        isDeletedForEveryone: true,
        text: "",
        media_url: "",
        reactions: [],
      });
    };

    const onDeletedForMe = ({ messageId, chatId: cid }) => {
      if (cid && !thisChat(cid)) return;
      removeMessage(messageId);
    };

    const onEdited = ({ messageId, chatId: cid, text, editedAt }) => {
      if (cid && !thisChat(cid)) return;
      patchMessage(messageId, { text, editedAt });
    };

    const onReaction = ({ messageId, chatId: cid, reactions }) => {
      if (cid && !thisChat(cid)) return;
      patchMessage(messageId, { reactions: reactions || [] });
    };

    socket.on("receiveMessage", onIncoming);
    socket.on("receiveMessage", onOwnEcho);
    socket.on("newMessageAlert", onAlert);
    socket.on("message-delivered", onDelivered);
    socket.on("messageRead", onRead);
    socket.on("messageDeleted", onDeleted);
    socket.on("messageDeletedForMe", onDeletedForMe);
    socket.on("messageEdited", onEdited);
    socket.on("messageReaction", onReaction);

    return () => {
      socket.off("receiveMessage", onIncoming);
      socket.off("receiveMessage", onOwnEcho);
      socket.off("newMessageAlert", onAlert);
      socket.off("message-delivered", onDelivered);
      socket.off("messageRead", onRead);
      socket.off("messageDeleted", onDeleted);
      socket.off("messageDeletedForMe", onDeletedForMe);
      socket.off("messageEdited", onEdited);
      socket.off("messageReaction", onReaction);
    };
  }, [socket, upsertMessage, patchMessage, removeMessage]);

  const clearLocal = useCallback(() => {
    cacheRef.current = [];
    applyMessages([]);
    setHasMore(false);
    if (userId) {
      localStorage.removeItem(historyKey(userId));
      localStorage.removeItem(outboxKey(userId));
    }
  }, [userId, applyMessages]);

  return {
    messages,
    loading,
    error,
    hasMore,
    loadingOlder,
    loadOlder,
    loadContext,
    reload: load,
    upsertMessage,
    patchMessage,
    removeMessage,
    applyMessages,
    setMessages: applyMessages,
    clearLocal,
    outbox,
  };
}
