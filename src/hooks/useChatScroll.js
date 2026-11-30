import { useRef, useEffect, useCallback, useState, useLayoutEffect } from "react";

const NEAR_BOTTOM_PX = 80;
const TOP_TRIGGER_PX = 180;

/**
 * All scrolling behaviour for a message thread, from one listener.
 *
 * ChatBox and ChatMessagesFull between them attached five separate
 * `scroll` listeners to the same element — two for "near bottom", one for
 * direction, one for pagination and one for seen-tracking — and one of
 * them was re-attached on every new message. This attaches once (passive)
 * and derives everything from a single rAF-throttled read.
 *
 * It also handles the two things the old code got wrong:
 *  • scroll position was not preserved when older messages were prepended,
 *    so the view jumped;
 *  • "scroll to bottom" ran even while the user was reading older messages.
 */
export default function useChatScroll({
  containerRef,
  messageCount,
  conversationKey,
  onReachTop,
  onScroll,
}) {
  const [atBottom, setAtBottom] = useState(true);
  const atBottomRef = useRef(true);
  const userScrollingRef = useRef(false);
  const idleTimerRef = useRef(null);
  const frameRef = useRef(0);

  // Set before prepending older messages; consumed by the layout effect
  // below to restore the reading position.
  const anchorRef = useRef(null);
  const didInitialJumpRef = useRef(false);

  /* ── The single listener ────────────────────────────────────────────── */
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return undefined;

    const read = () => {
      frameRef.current = 0;
      const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
      const near = distance <= NEAR_BOTTOM_PX;
      atBottomRef.current = near;
      setAtBottom((prev) => (prev === near ? prev : near));

      if (el.scrollTop <= TOP_TRIGGER_PX) onReachTop?.();
      onScroll?.();
    };

    const handler = () => {
      userScrollingRef.current = true;
      clearTimeout(idleTimerRef.current);
      idleTimerRef.current = setTimeout(() => {
        userScrollingRef.current = false;
      }, 260);
      // Throttle to one read per frame: scroll fires far faster than the
      // browser can paint, and each read forces layout.
      if (!frameRef.current) frameRef.current = requestAnimationFrame(read);
    };

    el.addEventListener("scroll", handler, { passive: true });
    read();

    return () => {
      el.removeEventListener("scroll", handler);
      clearTimeout(idleTimerRef.current);
      if (frameRef.current) cancelAnimationFrame(frameRef.current);
      frameRef.current = 0;
    };
  }, [containerRef, onReachTop, onScroll]);

  /* ── Jump helpers ───────────────────────────────────────────────────── */
  const scrollToBottom = useCallback(
    (behavior = "smooth") => {
      const el = containerRef.current;
      if (!el) return;
      el.scrollTo({ top: el.scrollHeight, behavior });
      atBottomRef.current = true;
      setAtBottom(true);
    },
    [containerRef]
  );

  const captureAnchor = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    anchorRef.current = {
      key: conversationKey,
      scrollHeight: el.scrollHeight,
      scrollTop: el.scrollTop,
    };
  }, [containerRef, conversationKey]);

  /* ── Restore position after a prepend ───────────────────────────────
     Runs before paint, so the user never sees the jump.                 */
  useLayoutEffect(() => {
    const el = containerRef.current;
    const anchor = anchorRef.current;
    anchorRef.current = null;

    if (!el) return;

    if (anchor && anchor.key === conversationKey) {
      // Keep the message that was under the cursor exactly where it was.
      el.scrollTop = anchor.scrollTop + (el.scrollHeight - anchor.scrollHeight);
      return;
    }

    // First render of a conversation: land at the latest message with no
    // animation, so the thread opens already in the right place.
    if (!didInitialJumpRef.current && messageCount > 0) {
      didInitialJumpRef.current = true;
      el.scrollTop = el.scrollHeight;
      atBottomRef.current = true;
      setAtBottom(true);
      return;
    }

    // New message while the user was already at the bottom: follow it.
    // If they are reading history, leave them alone.
    if (atBottomRef.current && !userScrollingRef.current) {
      el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    }
  }, [messageCount, conversationKey, containerRef]);

  /* ── Reset when the conversation changes ───────────────────────────── */
  useEffect(() => {
    didInitialJumpRef.current = false;
    anchorRef.current = null;
    atBottomRef.current = true;
    setAtBottom(true);
  }, [conversationKey]);

  /* ── Scroll to, and briefly highlight, one message ────────────────── */
  const scrollToMessage = useCallback(
    (messageId, { behavior = "smooth" } = {}) => {
      const el =
        document.getElementById(`msg_${messageId}`) ||
        containerRef.current?.querySelector(`[data-message-id="${messageId}"]`);
      if (!el) return false;
      el.scrollIntoView({ behavior, block: "center" });
      el.classList.add("is-flash");
      // Matches the 1.6s flash animation.
      setTimeout(() => el.classList.remove("is-flash"), 1700);
      return true;
    },
    [containerRef]
  );

  return {
    atBottom,
    atBottomRef,
    isUserScrolling: userScrollingRef,
    scrollToBottom,
    scrollToMessage,
    captureAnchor,
  };
}
