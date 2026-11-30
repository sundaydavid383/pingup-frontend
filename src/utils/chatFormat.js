/* ═══════════════════════════════════════════════════════════════════════
   Chat helpers — pure functions, no React, no DOM.
   Pulled out of ChatBox/ChatMessagesFull so the rules that decide message
   order, grouping, previews and link detection can be unit-tested and
   reused by the DM view, the group view and the conversation list.
   ═══════════════════════════════════════════════════════════════════════ */

export const MEDIA_TYPES = ["image", "audio", "video", "file"];

/** A message that exists only on this device until the server confirms it. */
export const isTempId = (id) => String(id ?? "").startsWith("temp_");

/* ── Ordering ──────────────────────────────────────────────────────────
   Two messages created in the same millisecond must still have a stable
   order, otherwise the list reshuffles between renders. Falling back to
   the id makes the comparison total.                                    */
export const compareMessages = (a, b) => {
  const delta =
    new Date(a?.createdAt).getTime() - new Date(b?.createdAt).getTime();
  if (delta) return delta;
  return String(a?._id).localeCompare(String(b?._id));
};

/**
 * Merge message lists by id, newest field values winning, and return them
 * sorted oldest-first. Used for cache + server + outbox reconciliation.
 */
export const mergeMessages = (...groups) => {
  const byId = new Map();
  groups.flat().forEach((message) => {
    if (message?._id == null) return;
    const key = String(message._id);
    byId.set(key, { ...byId.get(key), ...message });
  });
  return [...byId.values()].sort(compareMessages);
};

/**
 * True when the list is already in ascending order — lets callers skip a
 * sort on the common path (the server already returns ordered pages).
 */
export const isSorted = (messages) => {
  for (let i = 1; i < messages.length; i += 1) {
    if (compareMessages(messages[i - 1], messages[i]) > 0) return false;
  }
  return true;
};

/** Sort only when needed, so a sorted array is returned as-is. */
export const ensureSorted = (messages) =>
  isSorted(messages) ? messages : [...messages].sort(compareMessages);

/* ── Day grouping ──────────────────────────────────────────────────────── */

const startOfDay = (value) => {
  const d = new Date(value);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};

/** "Today" / "Yesterday" / "12 Mar 2025", formatted once per day. */
export const dayLabel = (value, now = new Date()) => {
  const day = startOfDay(value);
  const today = startOfDay(now);
  if (day === today) return "Today";
  if (day === today - 86_400_000) return "Yesterday";
  const d = new Date(value);
  const sameYear = d.getFullYear() === now.getFullYear();
  return d.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    ...(sameYear ? {} : { year: "numeric" }),
  });
};

/* ── Message grouping ──────────────────────────────────────────────────
   Consecutive messages from one person within a few minutes read as one
   turn: a single tail, one timestamp, tight spacing. Without this every
   message carries its own avatar-less bubble and its own clock, which is
   what made bursts look like separate conversations.                     */
export const GROUP_WINDOW_MS = 5 * 60 * 1000;

/**
 * Walk the ordered list once and annotate each message with its position
 * inside its run of same-sender messages, plus the day separator that
 * should precede it.
 *
 * @returns {Array<{message, dayLabel: string|null, isGroupStart: boolean,
 *                  isGroupEnd: boolean, sentByMe: boolean}>}
 */
export const buildMessageRows = (messages, myId, now = new Date()) => {
  const ordered = ensureSorted(messages);
  const rows = [];
  let lastDay = null;

  for (let i = 0; i < ordered.length; i += 1) {
    const message = ordered[i];
    const prev = ordered[i - 1];
    const next = ordered[i + 1];

    const day = startOfDay(message.createdAt);
    const newDay = day !== lastDay;
    lastDay = day;

    const sameSenderAs = (other) =>
      other && String(other.from_user_id) === String(message.from_user_id);
    const within = (other) =>
      other &&
      Math.abs(
        new Date(message.createdAt).getTime() -
          new Date(other.createdAt).getTime()
      ) <= GROUP_WINDOW_MS;

    // A day separator always starts a new run, so a run never spans days.
    const isGroupStart = newDay || !sameSenderAs(prev) || !within(prev);
    const nextStartsNewDay =
      next && startOfDay(next.createdAt) !== day;
    const isGroupEnd =
      !next || nextStartsNewDay || !sameSenderAs(next) || !within(next);

    rows.push({
      message,
      dayLabel: newDay ? dayLabel(message.createdAt, now) : null,
      isGroupStart,
      isGroupEnd,
      sentByMe: String(message.from_user_id) === String(myId),
    });
  }

  return rows;
};

/* ── Previews ──────────────────────────────────────────────────────────── */

/** Short label for a conversation list row or a quoted reply. */
export const messagePreview = (message) => {
  if (!message) return "";
  if (message.isDeletedForEveryone) return "This message was deleted";
  if (message.text) return message.text;
  switch (message.message_type) {
    case "image":
      return "Photo";
    case "audio":
      return "Voice message";
    case "video":
      return "Video";
    case "file":
      return message.media_meta?.name || "Attachment";
    case "meeting":
      return message.meeting?.title || "Meeting invitation";
    default:
      return "";
  }
};

/* ── Attachments ───────────────────────────────────────────────────────── */

/** Classify a File the same way the server will, so previews match. */
export const attachmentKind = (file) => {
  const mime = file?.type || "";
  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("video/")) return "video";
  if (mime.startsWith("audio/")) return "audio";
  return "file";
};

export const MAX_ATTACHMENT_BYTES = 50 * 1024 * 1024; // matches multer

export const formatBytes = (bytes) => {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  const units = ["KB", "MB", "GB"];
  let value = n / 1024;
  let i = 0;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i += 1;
  }
  return `${value < 10 ? value.toFixed(1) : Math.round(value)} ${units[i]}`;
};

export const formatDuration = (seconds) => {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
};

/* ── Links ─────────────────────────────────────────────────────────────
   Message text was rendered as a flat string, so URLs were not clickable.
   This splits text into plain and link segments for the renderer; it never
   builds HTML, so there is nothing to inject.                            */

// Deliberately conservative: http(s) and bare www., stopping before
// trailing punctuation so "see https://x.com." does not swallow the dot.
const URL_PATTERN = /((?:https?:\/\/|www\.)[^\s<>"']+)/gi;
const TRAILING = /[.,!?;:)\]}'"]+$/;

export const splitLinks = (text) => {
  if (typeof text !== "string" || !text) return [];
  const segments = [];
  let cursor = 0;

  text.replace(URL_PATTERN, (match, _g, offset) => {
    if (offset > cursor) {
      segments.push({ type: "text", value: text.slice(cursor, offset) });
    }
    const trimmed = match.replace(TRAILING, "");
    const tail = match.slice(trimmed.length);
    segments.push({
      type: "link",
      value: trimmed,
      href: trimmed.startsWith("www.") ? `https://${trimmed}` : trimmed,
    });
    if (tail) segments.push({ type: "text", value: tail });
    cursor = offset + match.length;
    return match;
  });

  if (cursor < text.length) {
    segments.push({ type: "text", value: text.slice(cursor) });
  }
  return segments;
};

/** Only http(s) links are ever turned into anchors. */
export const isSafeHttpUrl = (href) => {
  try {
    const url = new URL(href);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
};

/* ── Read-more ─────────────────────────────────────────────────────────
   The old threshold was 100 characters, which clipped two ordinary
   sentences. Collapse only genuinely long messages, and prefer a line
   count so pasted blocks collapse too.                                   */
export const LONG_MESSAGE_CHARS = 700;
export const LONG_MESSAGE_LINES = 14;

export const isLongMessage = (text) =>
  typeof text === "string" &&
  (text.length > LONG_MESSAGE_CHARS ||
    text.split("\n").length > LONG_MESSAGE_LINES);

/** Cut at a word boundary so the collapsed form never splits a word. */
export const truncateMessage = (text, limit = LONG_MESSAGE_CHARS) => {
  if (typeof text !== "string" || text.length <= limit) return text;
  const slice = text.slice(0, limit);
  const lastSpace = slice.lastIndexOf(" ");
  return (lastSpace > limit * 0.6 ? slice.slice(0, lastSpace) : slice).trimEnd();
};

/* ── Presence ──────────────────────────────────────────────────────────── */

/**
 * Human presence line for the chat header. Returns "" when the other
 * person hides their last seen and is not online, so the header shows
 * nothing rather than a misleading "Offline".
 */
export const presenceLabel = ({ isOnline, lastActiveAt }, now = new Date()) => {
  if (isOnline) return "Online";
  if (!lastActiveAt) return "";

  const seen = new Date(lastActiveAt);
  const mins = Math.floor((now - seen) / 60000);
  if (mins < 1) return "Last seen just now";
  if (mins < 60) return `Last seen ${mins} min${mins === 1 ? "" : "s"} ago`;

  const time = seen.toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  });
  const day = startOfDay(seen);
  const today = startOfDay(now);
  if (day === today) return `Last seen today at ${time}`;
  if (day === today - 86_400_000) return `Last seen yesterday at ${time}`;

  const days = Math.round((today - day) / 86_400_000);
  if (days < 7) {
    return `Last seen ${seen.toLocaleDateString([], { weekday: "long" })} at ${time}`;
  }
  return `Last seen ${dayLabel(seen, now)}`;
};

/* ── Conversation list ordering ────────────────────────────────────────
   Pinned first, then most recent activity. The old version also bumped
   unread conversations above read ones, which made a row jump while the
   user was aiming at it.                                                 */
export const sortConversations = (conversations = []) =>
  [...conversations].sort((a, b) => {
    if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
    const at = a.lastMessage?.createdAt
      ? new Date(a.lastMessage.createdAt).getTime()
      : 0;
    const bt = b.lastMessage?.createdAt
      ? new Date(b.lastMessage.createdAt).getTime()
      : 0;
    return bt - at;
  });

/** Clock time inside a bubble. */
export const formatClock = (iso) =>
  new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

/* ── Receipts ──────────────────────────────────────────────────────────── */

/** Which tick to draw for an outgoing message. */
export const receiptState = (message) => {
  if (message?.failed || message?.status === "failed") return "failed";
  if (message?.status === "sending" || isTempId(message?._id)) return "sending";
  if (message?.status === "seen") return "seen";
  if (message?.status === "delivered") return "delivered";
  return "sent";
};

/** Collapse a reaction list into [{emoji, count, mine}] for rendering. */
export const summariseReactions = (reactions = [], myId) => {
  const byEmoji = new Map();
  reactions.forEach(({ emoji, userId }) => {
    if (!emoji) return;
    const entry = byEmoji.get(emoji) || { emoji, count: 0, mine: false };
    entry.count += 1;
    if (String(userId) === String(myId)) entry.mine = true;
    byEmoji.set(emoji, entry);
  });
  return [...byEmoji.values()].sort((a, b) => b.count - a.count);
};

export const REACTION_CHOICES = ["👍", "❤️", "😂", "😮", "😢", "🙏"];
