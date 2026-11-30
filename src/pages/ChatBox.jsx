import React, {
  useState,
  useEffect,
  useRef,
  useCallback,
  useMemo,
} from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ChevronDown, MessageSquare, Ban, WifiOff, Loader2 } from "lucide-react";
import toast from "react-hot-toast";

import axiosBase from "../utils/axiosBase";
import { useAuth } from "../context/AuthContext";
import { useSocket } from "../context/useSocket";
import { usePageActive } from "../context/PageActivity";
import { useScripture } from "../context/ScriptureContext";
import { useTheme } from "../context/ThemeContext";
import { useMeet } from "../context/MeetContext";
import { useMessageSeen } from "../../MessageSeenContext";
import useCall from "../hooks/useCall";

import useChatThread from "../hooks/useChatThread";
import useChatScroll from "../hooks/useChatScroll";
import useChatDraft from "../hooks/useChatDraft";
import useMessageSender from "../hooks/useMessageSender";
import useVoiceRecorder from "../hooks/useVoiceRecorder";
import useSeenManager from "../hooks/useSeenManager";

import ChatHeader from "../component/chat/ChatHeader";
import MessageList, { ThreadSkeleton } from "../component/chat/MessageList";
import MessageMenu from "../component/chat/MessageMenu";
import Composer from "../component/chat/Composer";
import ChatSearch from "../component/chat/ChatSearch";
import ConfirmDialog from "../component/shared/ConfirmDialog";
import ForwardDialog from "../component/chat/ForwardDialog";
import MediaViewer from "../component/shared/MediaViewer";
import VoiceRecorderPreview from "../component/shared/VoiceRecorderPreview";
import ProfileAvatar from "../component/shared/ProfileAvatar";
import { applyThemeVars, themeVarsFor } from "../component/themes";

import { presenceLabel, messagePreview, formatClock } from "../utils/chatFormat";
import "../styles/chat.css";
import "../component/themeDropdown.css";

const REPORT_REASONS = [
  { id: "spam", label: "Spam or misleading" },
  { id: "harassment", label: "Harassment or bullying" },
  { id: "inappropriate", label: "Inappropriate content" },
  { id: "fake", label: "Fake account" },
  { id: "other", label: "Something else" },
];

/**
 * A one-to-one conversation.
 *
 * This file used to be ~2,800 lines (including ~700 lines of commented-out
 * dead code) and owned message state, pagination, the socket wiring, voice
 * recording, scrolling, five dialogs and the whole composer. Those now live
 * in focused hooks and components; what remains here is the conversation's
 * own concerns — who it is with, which overlay is open, and the actions on
 * the conversation itself.
 */
export default function ChatBox({ userId: propUserId }) {
  const params = useParams();
  const navigate = useNavigate();
  const { user, sidebarOpen } = useAuth();
  const { socket, connected, onlineUsers, isOnline } = useSocket();
  const { closeBibleTool, setVoiceNoteModalOpen } = useScripture();
  const { currentTheme, getEffectiveTheme } = useTheme();
  const { initiateAudioCall, initiateVideoCall } = useCall();
  const meet = useMeet();
  const pageActive = usePageActive();

  const userId = propUserId || params.userId;
  const myId = user?._id;

  const {
    setActiveChatId,
    clearUnreadForChat,
    setUnreadForChat,
    refetchConversations,
    updateConversationLastMessage,
    getConvoByOtherUser,
  } = useMessageSeen();

  /* ── Who we're talking to ───────────────────────────────────────────── */
  const [receiver, setReceiver] = useState(null);
  const [chatId, setChatId] = useState(null);
  const [muted, setMuted] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [isBlocked, setIsBlocked] = useState(false);
  const [blockedByThem, setBlockedByThem] = useState(false);

  const rootRef = useRef(null);
  const scrollRef = useRef(null);
  const inputRef = useRef(null);

  /* ── Thread state ───────────────────────────────────────────────────── */
  const thread = useChatThread({ userId, chatId, myId, socket, isOnline });
  const { messages, loading, error, loadingOlder, loadOlder, loadContext } = thread;

  /* ── Composer state ─────────────────────────────────────────────────── */
  const { draft, setDraft, clearDraft } = useChatDraft(userId);
  const [attachment, setAttachment] = useState(null);
  const [replyTo, setReplyTo] = useState(null);
  const [editing, setEditing] = useState(null);

  /* ── Overlays ───────────────────────────────────────────────────────── */
  const [menuFor, setMenuFor] = useState(null); // { message, anchorEl }
  const [dialog, setDialog] = useState(null); // { kind, ... }
  const [searchOpen, setSearchOpen] = useState(false);
  const [forwarding, setForwarding] = useState(null);
  const [viewer, setViewer] = useState(null); // { index }
  const [busy, setBusy] = useState(false);
  const [reportReason, setReportReason] = useState("");
  const [typing, setTyping] = useState(false);

  /* ── Scrolling ──────────────────────────────────────────────────────── */
  const onReachTop = useCallback(() => {
    if (thread.hasMore || messages.length) loadOlder();
  }, [loadOlder, thread.hasMore, messages.length]);

  const scroll = useChatScroll({
    containerRef: scrollRef,
    messageCount: messages.length,
    conversationKey: userId,
    onReachTop,
  });

  /* ── Seen / read receipts (existing hook, unchanged) ────────────────── */
  const seen = useSeenManager({
    messages,
    setMessages: thread.applyMessages,
    chatId,
    userId: myId,
    socket,
    containerRef: scrollRef,
    enabled: Boolean(chatId) && pageActive,
  });

  // The seen manager and the scroll hook both need the scroll event; the
  // scroll hook owns the listener and forwards to the manager, so there is
  // one listener on the container rather than five.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || !seen.onContainerScroll) return undefined;
    el.addEventListener("scroll", seen.onContainerScroll, { passive: true });
    return () => el.removeEventListener("scroll", seen.onContainerScroll);
  }, [seen.onContainerScroll]);

  // Keep the conversation list's badge in step with what has actually been
  // read in the open thread.
  useEffect(() => {
    if (!chatId || !seen.hasInitialized) return;
    setUnreadForChat(chatId, seen.unseenBelowCount);
  }, [chatId, seen.unseenBelowCount, seen.hasInitialized, setUnreadForChat]);

  /* ── Fetch the contact and the room ─────────────────────────────────── */
  useEffect(() => {
    if (!userId || !myId) return undefined;
    let alive = true;

    // Show the cached contact instantly so the header is never empty.
    try {
      const cached = JSON.parse(localStorage.getItem(`chat_receiver_${userId}`) || "null");
      if (cached) setReceiver(cached);
    } catch {
      /* ignore */
    }
    const cachedRoom = localStorage.getItem(`chatId_${userId}`);
    if (cachedRoom) setChatId(cachedRoom);

    (async () => {
      try {
        const [contactRes, roomRes] = await Promise.all([
          axiosBase.get(`/api/user/${userId}`),
          axiosBase.get(`/api/chat/room`, { params: { user1: myId, user2: userId } }),
        ]);
        if (!alive) return;

        const contact = contactRes.data?.user || null;
        if (contact) {
          setReceiver(contact);
          try {
            localStorage.setItem(`chat_receiver_${userId}`, JSON.stringify(contact));
          } catch {
            /* cache is optional */
          }
        }

        const room = roomRes.data?.room;
        if (room?._id) {
          setChatId(room._id);
          try {
            localStorage.setItem(`chatId_${userId}`, room._id);
          } catch {
            /* ignore */
          }
          // ✅ Mute and pin state are now read from the server rather than
          // defaulting to false on every open.
          const me = String(myId);
          setMuted(Boolean(room.mutedBy?.some?.((m) => String(m.userId) === me)));
          setPinned(Boolean(room.pinnedBy?.some?.((m) => String(m.userId) === me)));
        }
      } catch (err) {
        if (!alive) return;
        if (err?.response?.status === 403) {
          // The recipient's privacy settings or a block.
          setBlockedByThem(true);
        } else {
          console.error("Unable to open conversation:", err);
        }
      }
    })();

    return () => {
      alive = false;
    };
  }, [userId, myId]);

  // Reset per-conversation overlay state when switching chats.
  useEffect(() => {
    setAttachment(null);
    setReplyTo(null);
    setEditing(null);
    setMenuFor(null);
    setSearchOpen(false);
    setViewer(null);
    setTyping(false);
    setBlockedByThem(false);
    setIsBlocked(localStorage.getItem(`blocked_${userId}`) === "true");
  }, [userId]);

  /* ── Apply the chosen chat theme to this subtree ────────────────────── */
  useEffect(() => {
    if (rootRef.current) {
      applyThemeVars(themeVarsFor(getEffectiveTheme()), rootRef.current);
    }
  }, [currentTheme, getEffectiveTheme]);

  /* ── Mark the chat open (clears badges and lock-screen notifications) ─ */
  useEffect(() => {
    if (!chatId || !pageActive) return undefined;
    setActiveChatId(chatId);
    clearUnreadForChat(chatId);
    navigator.serviceWorker?.controller?.postMessage({
      type: "CLEAR_CHAT_NOTIFICATIONS",
      chatId,
    });
    return () => setActiveChatId(null);
  }, [chatId, pageActive, setActiveChatId, clearUnreadForChat]);

  /* ── Join the room ──────────────────────────────────────────────────── */
  useEffect(() => {
    if (chatId && connected && socket) socket.emit("joinRoom", chatId);
  }, [chatId, connected, socket]);

  /* ── Typing indicator, block/unblock, presence ──────────────────────── */
  useEffect(() => {
    if (!socket || !userId) return undefined;
    let timer = null;

    const onTyping = ({ chatId: cid, from_user_id }) => {
      if (cid && chatId && String(cid) !== String(chatId)) return;
      if (String(from_user_id) === String(myId)) return;
      setTyping(true);
      clearTimeout(timer);
      // Falls back to a timeout in case the stopTyping event is lost.
      timer = setTimeout(() => setTyping(false), 3500);
    };
    const onStopTyping = ({ from_user_id }) => {
      if (String(from_user_id) === String(myId)) return;
      clearTimeout(timer);
      setTyping(false);
    };

    const onBlocked = ({ blockedBy }) => {
      if (String(blockedBy) === String(userId)) setBlockedByThem(true);
    };
    const onUnblocked = ({ unblockedBy }) => {
      if (String(unblockedBy) === String(userId)) setBlockedByThem(false);
    };
    const onPresence = ({ userId: who, lastActiveAt }) => {
      if (String(who) !== String(userId)) return;
      setReceiver((prev) =>
        prev ? { ...prev, lastActiveAt: lastActiveAt || new Date().toISOString() } : prev
      );
    };

    socket.on("typing", onTyping);
    socket.on("stopTyping", onStopTyping);
    socket.on("youWereBlocked", onBlocked);
    socket.on("youWereUnblocked", onUnblocked);
    socket.on("userOffline", onPresence);

    return () => {
      clearTimeout(timer);
      socket.off("typing", onTyping);
      socket.off("stopTyping", onStopTyping);
      socket.off("youWereBlocked", onBlocked);
      socket.off("youWereUnblocked", onUnblocked);
      socket.off("userOffline", onPresence);
    };
  }, [socket, userId, chatId, myId]);

  /* ── Sending ────────────────────────────────────────────────────────── */
  const sender = useMessageSender({
    chatId,
    toUserId: userId,
    myId,
    socket,
    connected,
    onlineUsers,
    thread,
    onSent: useCallback(
      (message) => {
        if (chatId) updateConversationLastMessage(chatId, message);
        scroll.scrollToBottom();
      },
      [chatId, updateConversationLastMessage, scroll]
    ),
  });

  /* ── Voice notes ────────────────────────────────────────────────────── */
  const recorder = useVoiceRecorder();

  useEffect(() => {
    const open = recorder.recording || Boolean(recorder.audioUrl);
    setVoiceNoteModalOpen(open);
    if (open) closeBibleTool();
  }, [recorder.recording, recorder.audioUrl, setVoiceNoteModalOpen, closeBibleTool]);

  useEffect(() => () => setVoiceNoteModalOpen(false), [setVoiceNoteModalOpen]);

  const sendVoiceNote = useCallback(async () => {
    if (!recorder.audioUrl) return;
    try {
      const blob = await fetch(recorder.audioUrl).then((r) => r.blob());
      const ext = (blob.type.split("/")[1] || "webm").split(";")[0];
      const file = new File([blob], `voice_${Date.now()}.${ext}`, {
        type: blob.type || "audio/webm",
      });
      recorder.discard();
      await sender.send({ file, replyTo });
      setReplyTo(null);
    } catch (err) {
      console.error("Unable to send voice note:", err);
      toast.error("Couldn't send that voice note.");
    }
  }, [recorder, sender, replyTo]);

  /* ── Composer actions ───────────────────────────────────────────────── */
  const handleSend = useCallback(async () => {
    // Edit mode reuses the same send button.
    if (editing) {
      const text = draft.trim();
      if (!text) return;
      setBusy(true);
      try {
        await axiosBase.patch(`/api/messages/${editing._id}`, { text });
        // The server broadcasts messageEdited to the room, including us, so
        // the optimistic patch here is only to make it feel instant.
        thread.patchMessage(editing._id, { text, editedAt: new Date().toISOString() });
        setEditing(null);
        clearDraft();
      } catch (err) {
        toast.error(err?.response?.data?.error || "Couldn't save that edit.");
      } finally {
        setBusy(false);
      }
      return;
    }

    const text = draft;
    const file = attachment;
    // Clear the composer up front so typing can continue immediately; the
    // optimistic row is already on screen.
    clearDraft();
    setAttachment(null);
    const quoted = replyTo;
    setReplyTo(null);

    const ok = await sender.send({ text, file, replyTo: quoted });
    if (!ok && !text.trim() && file) {
      // Nothing was queued (e.g. no chat room yet) — give the file back.
      setAttachment(file);
    }
  }, [editing, draft, attachment, replyTo, sender, clearDraft, thread]);

  const startReply = useCallback(
    (message) => {
      setEditing(null);
      setReplyTo({
        ...message,
        who:
          String(message.from_user_id) === String(myId)
            ? "yourself"
            : receiver?.name || receiver?.username || "them",
      });
      requestAnimationFrame(() => inputRef.current?.focus());
    },
    [myId, receiver]
  );

  const startEdit = useCallback(
    (message) => {
      setReplyTo(null);
      setEditing(message);
      setDraft(message.text || "");
      requestAnimationFrame(() => inputRef.current?.focus());
    },
    [setDraft]
  );

  const cancelEdit = useCallback(() => {
    setEditing(null);
    clearDraft();
  }, [clearDraft]);

  const copyMessage = useCallback(async (message) => {
    const text = message.text || "";
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Copied");
    } catch {
      toast.error("Couldn't copy that.");
    }
  }, []);

  /* ── Reactions ──────────────────────────────────────────────────────── */
  const toggleReaction = useCallback(
    async (message, emoji) => {
      if (String(message._id).startsWith("temp_")) return;
      // Optimistic: swap my reaction locally, then let the server's
      // broadcast be the source of truth.
      const mine = (message.reactions || []).find(
        (r) => String(r.userId) === String(myId)
      );
      const next = (message.reactions || []).filter(
        (r) => String(r.userId) !== String(myId)
      );
      if (!mine || mine.emoji !== emoji) next.push({ userId: myId, emoji });
      thread.patchMessage(message._id, { reactions: next });

      try {
        await axiosBase.post(`/api/messages/${message._id}/reaction`, { emoji });
      } catch (err) {
        // Put it back the way it was.
        thread.patchMessage(message._id, { reactions: message.reactions || [] });
        toast.error(err?.response?.data?.error || "Couldn't save that reaction.");
      }
    },
    [myId, thread]
  );

  /* ── Delete ─────────────────────────────────────────────────────────── */
  const deleteMessage = useCallback(
    async (message, forEveryone) => {
      setBusy(true);
      try {
        // ✅ These used to call /api/chat/message/:id, which does not exist
        // — every delete 404'd and the message stayed on screen.
        await axiosBase.delete(
          forEveryone
            ? `/api/messages/${message._id}`
            : `/api/messages/${message._id}/for-me`
        );
        if (forEveryone) {
          thread.patchMessage(message._id, {
            isDeletedForEveryone: true,
            text: "",
            media_url: "",
            reactions: [],
          });
        } else {
          thread.removeMessage(message._id);
        }
        setDialog(null);
        refetchConversations();
      } catch (err) {
        toast.error(err?.response?.data?.error || "Couldn't delete that message.");
      } finally {
        setBusy(false);
      }
    },
    [thread, refetchConversations]
  );

  /* ── Jump to a quoted or searched message ───────────────────────────── */
  const jumpToMessage = useCallback(
    async (messageId) => {
      if (scroll.scrollToMessage(messageId)) return;
      // Not rendered: pull the window around it from the server, then jump.
      const ok = await loadContext(messageId);
      if (!ok) {
        toast.error("Couldn't find that message.");
        return;
      }
      // Wait for the new rows to mount.
      requestAnimationFrame(() =>
        requestAnimationFrame(() => scroll.scrollToMessage(messageId))
      );
    },
    [scroll, loadContext]
  );

  /* ── Conversation actions ───────────────────────────────────────────── */
  const toggleMute = useCallback(async () => {
    if (!chatId) return;
    const next = !muted;
    setMuted(next); // optimistic — this is cheap and reversible
    try {
      await axiosBase.post(`/api/chat/${chatId}/mute`, { muted: next });
      // ✅ Replaces a raw window.alert().
      toast.success(next ? "Notifications muted" : "Notifications unmuted");
    } catch {
      setMuted(!next);
      toast.error("Couldn't change notification settings.");
    }
  }, [chatId, muted]);

  const togglePin = useCallback(async () => {
    if (!chatId) return;
    const next = !pinned;
    setPinned(next);
    try {
      await axiosBase.post(`/api/chat/${chatId}/pin`, { pinned: next });
      toast.success(next ? "Conversation pinned" : "Conversation unpinned");
      refetchConversations();
    } catch {
      setPinned(!next);
      toast.error("Couldn't update this conversation.");
    }
  }, [chatId, pinned, refetchConversations]);

  const clearConversation = useCallback(async () => {
    if (!chatId) return;
    setBusy(true);
    try {
      await axiosBase.delete(`/api/chat/${chatId}/messages`);
      thread.clearLocal();
      setDialog(null);
      toast.success("Conversation cleared");
      refetchConversations();
    } catch (err) {
      toast.error(err?.response?.data?.message || "Couldn't clear this conversation.");
    } finally {
      setBusy(false);
    }
  }, [chatId, thread, refetchConversations]);

  const toggleBlock = useCallback(async () => {
    const target = receiver?._id || userId;
    if (!target) return;
    setBusy(true);
    try {
      const { data } = await axiosBase.post(`/api/user/block/${target}`, {});
      const nowBlocked = Boolean(data?.blocked);
      setIsBlocked(nowBlocked);
      setDialog(null);

      if (nowBlocked) {
        localStorage.setItem(`blocked_${userId}`, "true");
        thread.clearLocal();
        socket?.emit("userBlocked", { blockedUserId: target, blockerUserId: myId });
        toast.success(`${receiver?.username || "User"} blocked`);
      } else {
        localStorage.removeItem(`blocked_${userId}`);
        socket?.emit("userUnblocked", { unblockedUserId: target, unblockerUserId: myId });
        toast.success(`${receiver?.username || "User"} unblocked`);
        thread.reload();
      }
      refetchConversations();
    } catch (err) {
      const offline = !err?.response || err.code === "ERR_NETWORK";
      toast.error(
        offline
          ? "No connection. Check your internet and try again."
          : err?.response?.data?.message || "That didn't work. Please try again."
      );
    } finally {
      setBusy(false);
    }
  }, [receiver, userId, myId, socket, thread, refetchConversations]);

  const submitReport = useCallback(async () => {
    if (!reportReason) return;
    setBusy(true);
    try {
      await axiosBase.post(`/api/user/report/${receiver?._id || userId}`, {
        reason: reportReason,
      });
      setDialog(null);
      setReportReason("");
      toast.success("Report sent. Thank you — we'll review it.");
    } catch (err) {
      toast.error(err?.response?.data?.message || "Couldn't send that report.");
    } finally {
      setBusy(false);
    }
  }, [reportReason, receiver, userId]);

  /* ── Meetings ───────────────────────────────────────────────────────── */
  const joinMeeting = useCallback(
    (meeting) => {
      if (!meeting?.groupId) return;
      meet?.openMeeting(meeting.groupId, {
        groupName: meeting.title || "Meeting",
        video: meeting.kind !== "audio",
      });
    },
    [meet]
  );

  // Sharing the live meeting into this conversation, so an invite arrives
  // as a card rather than a pasted link.
  const shareMeeting = useCallback(async () => {
    const session = meet?.session;
    if (!session?.groupId) {
      toast.error("You're not in a meeting right now.");
      return;
    }
    await sender.send({
      meeting: {
        groupId: session.groupId,
        title: session.groupName || "Meeting",
        kind: session.video === false ? "audio" : "video",
      },
    });
  }, [meet, sender]);

  /* ── Derived ────────────────────────────────────────────────────────── */
  const imageMessages = useMemo(
    () => messages.filter((m) => m.message_type === "image" && m.media_url),
    [messages]
  );

  const presence = useMemo(() => {
    if (!receiver) return "";
    return presenceLabel({
      isOnline: onlineUsers?.has?.(String(receiver._id)),
      lastActiveAt: receiver.lastActiveAt,
    });
  }, [receiver, onlineUsers]);

  const firstUnreadId = useMemo(() => {
    if (!seen.hasInitialized) return null;
    const boundary = seen.chatOpenLastSeenMessage;
    const after = boundary ? Date.parse(boundary.createdAt) : -Infinity;
    let bestId = null;
    let bestAt = Infinity;
    for (const m of messages) {
      if (String(m.from_user_id) === String(myId)) continue;
      if (String(m._id).startsWith("temp_")) continue;
      const at = Date.parse(m.createdAt);
      if (!(at > after) || at >= bestAt) continue;
      bestAt = at;
      bestId = m._id;
    }
    return bestId;
  }, [messages, seen.hasInitialized, seen.chatOpenLastSeenMessage, myId]);

  const myReactionOn = useCallback(
    (message) =>
      (message?.reactions || []).find((r) => String(r.userId) === String(myId))?.emoji,
    [myId]
  );

  const senderName = receiver?.name || receiver?.username || "They";
  const composerDisabled = isBlocked || blockedByThem || !chatId;

  /* ── Render ─────────────────────────────────────────────────────────── */

  const body = () => {
    if (isBlocked) {
      return (
        <div className="cv-state">
          <div className="cv-state-icon" style={{ background: "#fff4ed", color: "#c2410c" }}>
            <Ban size={24} />
          </div>
          <h2>You blocked {receiver?.username || "this person"}</h2>
          <p>They can&rsquo;t message or call you. Unblock to start talking again.</p>
          <button
            type="button"
            className="cv-btn cv-btn-primary"
            onClick={() => setDialog({ kind: "block" })}
          >
            Unblock
          </button>
        </div>
      );
    }

    if (blockedByThem) {
      return (
        <div className="cv-state">
          <div className="cv-state-icon" style={{ background: "#fff4ed", color: "#c2410c" }}>
            <Ban size={24} />
          </div>
          <h2>You can&rsquo;t message {receiver?.username || "this person"}</h2>
          <p>
            They aren&rsquo;t accepting messages from you. Anything you already sent is
            still here.
          </p>
        </div>
      );
    }

    if (loading && messages.length === 0) return <ThreadSkeleton />;

    if (error && messages.length === 0) {
      return (
        <div className="cv-state">
          <div className="cv-state-icon" style={{ background: "#fef2f2", color: "#b91c1c" }}>
            <WifiOff size={24} />
          </div>
          <h2>
            {error === "forbidden"
              ? "This conversation isn't available"
              : "Couldn't load this conversation"}
          </h2>
          <p>
            {error === "forbidden"
              ? "You don't have access to it."
              : "Check your connection, then try again."}
          </p>
          {error !== "forbidden" && (
            <button type="button" className="cv-btn cv-btn-primary" onClick={thread.reload}>
              Try again
            </button>
          )}
        </div>
      );
    }

    if (messages.length === 0) {
      return (
        <div className="cv-state">
          {receiver ? (
            <ProfileAvatar user={receiver} size={64} />
          ) : (
            <div className="cv-state-icon">
              <MessageSquare size={24} />
            </div>
          )}
          <h2 style={{ marginTop: 6 }}>{senderName}</h2>
          <p>
            This is the start of your conversation. Say hello, send a photo, or
            start a call.
          </p>
        </div>
      );
    }

    return (
      <MessageList
        messages={messages}
        myId={myId}
        senderName={senderName}
        firstUnreadId={firstUnreadId}
        showUnreadDivider={Boolean(firstUnreadId)}
        loadingOlder={loadingOlder}
        typing={typing}
        registerMessageRef={seen.setMessageRef}
        onOpenMenu={(message, anchorEl) => setMenuFor({ message, anchorEl })}
        onOpenImage={(message) => {
          const index = imageMessages.findIndex((m) => m.media_url === message.media_url);
          if (index !== -1) setViewer({ index });
        }}
        onJumpToQuoted={(quoted) => jumpToMessage(quoted._id)}
        onRetry={sender.retry}
        onToggleReaction={toggleReaction}
        onJoinMeeting={joinMeeting}
      />
    );
  };

  return (
    <div className="cv" ref={rootRef}>
      <ChatHeader
        receiver={receiver}
        presence={presence}
        typing={typing}
        isOnline={(id) => onlineUsers?.has?.(String(id))}
        loading={loading && !receiver}
        muted={muted}
        pinned={pinned}
        isBlocked={isBlocked}
        themeTargetRef={rootRef}
        showBack={!sidebarOpen || window.innerWidth < 768}
        onBack={() => navigate(-1)}
        onOpenProfile={() => receiver?._id && navigate(`/profile/${receiver._id}`)}
        onAudioCall={() =>
          receiver?._id &&
          initiateAudioCall(
            receiver._id,
            receiver.name,
            receiver.profilePicUrl || receiver.profile_picture || null
          )
        }
        onVideoCall={() =>
          receiver?._id &&
          initiateVideoCall(
            receiver._id,
            receiver.name,
            receiver.profilePicUrl || receiver.profile_picture || null
          )
        }
        onSearch={() => setSearchOpen(true)}
        onToggleMute={toggleMute}
        onTogglePin={togglePin}
        onClearChat={() => setDialog({ kind: "clear" })}
        onBlock={() => setDialog({ kind: "block" })}
        onReport={() => setDialog({ kind: "report" })}
      />

      <div className="cv-scroll" ref={scrollRef}>
        {body()}
      </div>

      {!scroll.atBottom && messages.length > 0 && (
        <button
          type="button"
          className="cv-jump"
          onClick={() => scroll.scrollToBottom()}
          aria-label="Go to the latest message"
        >
          <ChevronDown size={20} />
          {seen.unseenBelowCount > 0 && (
            <span className="cv-jump-badge">
              {seen.unseenBelowCount > 99 ? "99+" : seen.unseenBelowCount}
            </span>
          )}
        </button>
      )}

      <Composer
        inputRef={inputRef}
        draft={draft}
        onDraftChange={setDraft}
        attachment={attachment}
        onAttach={setAttachment}
        onClearAttachment={() => setAttachment(null)}
        replyTo={replyTo}
        editing={editing}
        onCancelReply={() => setReplyTo(null)}
        onCancelEdit={cancelEdit}
        onSend={handleSend}
        onStartRecording={recorder.start}
        sending={sender.sending || busy}
        uploadProgress={sender.uploadProgress}
        disabled={composerDisabled}
        placeholder={
          composerDisabled ? "You can't reply to this conversation" : "Write a message"
        }
        onTyping={() => {
          if (socket && chatId && myId) {
            socket.emit("typing", { chatId, from_user_id: myId });
          }
        }}
        onStopTyping={() => {
          if (socket && chatId && myId) {
            socket.emit("stopTyping", { chatId, from_user_id: myId });
          }
        }}
      />

      {/* ── Overlays ── */}
      {searchOpen && (
        <ChatSearch
          chatId={chatId}
          myId={myId}
          otherName={senderName}
          onClose={() => setSearchOpen(false)}
          onJump={(message) => {
            setSearchOpen(false);
            jumpToMessage(message._id);
          }}
        />
      )}

      {menuFor && (
        <MessageMenu
          message={menuFor.message}
          anchorEl={menuFor.anchorEl}
          sentByMe={String(menuFor.message.from_user_id) === String(myId)}
          myReaction={myReactionOn(menuFor.message)}
          onClose={() => setMenuFor(null)}
          onReply={startReply}
          onCopy={copyMessage}
          onEdit={startEdit}
          onForward={(message) => setForwarding(message)}
          onReact={toggleReaction}
          onInfo={(message) => setDialog({ kind: "info", message })}
          onDelete={(message) => setDialog({ kind: "delete", message })}
        />
      )}

      {viewer && (
        <MediaViewer
          post={{
            attachments: imageMessages.map((m) => ({ url: m.media_url })),
            content: "",
          }}
          initialIndex={viewer.index}
          onClose={() => setViewer(null)}
        />
      )}

      {forwarding && (
        <ForwardDialog
          message={forwarding}
          myId={myId}
          onClose={() => setForwarding(null)}
        />
      )}

      <VoiceRecorderPreview
        audioURL={recorder.audioUrl}
        recording={recorder.recording}
        stopRecording={recorder.stop}
        cancelRecording={recorder.cancel}
        togglePause={recorder.togglePause}
        isPaused={recorder.paused}
        recordTime={recorder.seconds}
        setAudioURL={() => recorder.discard()}
        scrollToBottom={scroll.scrollToBottom}
        sendMessage={sendVoiceNote}
      />

      {/* ── Dialogs ── */}
      {dialog?.kind === "delete" && (
        <ConfirmDialog
          title="Delete this message?"
          description={
            String(dialog.message.from_user_id) === String(myId)
              ? "You can remove it just for you, or for everyone in this conversation."
              : "It will be removed from your view only. The other person will still see it."
          }
          confirmLabel="Delete for me"
          busy={busy}
          busyLabel="Deleting…"
          onCancel={() => setDialog(null)}
          onConfirm={() => deleteMessage(dialog.message, false)}
        >
          {String(dialog.message.from_user_id) === String(myId) && (
            <button
              type="button"
              className="cv-btn cv-btn-danger"
              style={{ width: "100%", marginBottom: 10 }}
              disabled={busy}
              onClick={() => deleteMessage(dialog.message, true)}
            >
              Delete for everyone
            </button>
          )}
        </ConfirmDialog>
      )}

      {dialog?.kind === "clear" && (
        <ConfirmDialog
          title="Clear this conversation?"
          description="Every message here will be permanently deleted for you. This can't be undone."
          confirmLabel="Clear conversation"
          busy={busy}
          busyLabel="Clearing…"
          onCancel={() => setDialog(null)}
          onConfirm={clearConversation}
        />
      )}

      {dialog?.kind === "block" && (
        <ConfirmDialog
          title={
            isBlocked
              ? `Unblock ${receiver?.username || "this person"}?`
              : `Block ${receiver?.username || "this person"}?`
          }
          description={
            isBlocked
              ? "They'll be able to message and call you again."
              : "They won't be able to message or call you. You can undo this at any time."
          }
          confirmLabel={isBlocked ? "Unblock" : "Block"}
          tone={isBlocked ? "primary" : "danger"}
          busy={busy}
          busyLabel={isBlocked ? "Unblocking…" : "Blocking…"}
          onCancel={() => setDialog(null)}
          onConfirm={toggleBlock}
        />
      )}

      {dialog?.kind === "report" && (
        <ConfirmDialog
          title={`Report ${receiver?.username || "this person"}`}
          description="Tell us what's wrong so we can review it."
          confirmLabel="Send report"
          busy={busy}
          busyLabel="Sending…"
          disabled={!reportReason}
          onCancel={() => {
            setDialog(null);
            setReportReason("");
          }}
          onConfirm={submitReport}
        >
          <div className="cv-dialog-choices" role="radiogroup" aria-label="Reason">
            {REPORT_REASONS.map((r, i) => (
              <label key={r.id} className="cv-dialog-choice">
                <input
                  type="radio"
                  name="report-reason"
                  value={r.id}
                  checked={reportReason === r.id}
                  onChange={(e) => setReportReason(e.target.value)}
                  data-autofocus={i === 0 ? "true" : undefined}
                />
                {r.label}
              </label>
            ))}
          </div>
        </ConfirmDialog>
      )}

      {dialog?.kind === "info" && (
        <ConfirmDialog
          title="Message info"
          confirmLabel="Done"
          tone="primary"
          cancelLabel="Close"
          onCancel={() => setDialog(null)}
          onConfirm={() => setDialog(null)}
        >
          <dl style={{ display: "grid", gap: 8, marginBottom: 18, fontSize: 13.5 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
              <dt style={{ color: "var(--pro-muted)" }}>Sent</dt>
              <dd style={{ margin: 0 }}>{formatClock(dialog.message.createdAt)}</dd>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
              <dt style={{ color: "var(--pro-muted)" }}>Status</dt>
              <dd style={{ margin: 0, textTransform: "capitalize" }}>
                {dialog.message.status || "sent"}
              </dd>
            </div>
            {dialog.message.editedAt && (
              <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
                <dt style={{ color: "var(--pro-muted)" }}>Edited</dt>
                <dd style={{ margin: 0 }}>{formatClock(dialog.message.editedAt)}</dd>
              </div>
            )}
            <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
              <dt style={{ color: "var(--pro-muted)" }}>Preview</dt>
              <dd
                style={{
                  margin: 0,
                  maxWidth: "60%",
                  textAlign: "right",
                  color: "var(--pro-muted)",
                }}
              >
                {messagePreview(dialog.message)}
              </dd>
            </div>
          </dl>
        </ConfirmDialog>
      )}
    </div>
  );
}
