import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { soundsEnabled } from "../utils/sounds";
import { useMessageSeen } from '../../MessageSeenContext'; // Corrected import path
import ProfileAvatar from "../component/shared/ProfileAvatar";
import ThemeDropdown, { applyThemeVars, themeVarsFor } from "../component/ThemeDropdown";
import "../component/themeDropdown.css";
import './chatbox.css'
import '../styles/chat-highlight.css'
import { useTheme } from "../context/ThemeContext";
import AudioMessage from "../component/shared/AudioMessage";
import ChatMessagesFull from "../component/ChatMessagesFull";
import ChatboxHeader from "../component/shared/ChatboxHeader";
import ChatboxInput from "../component/shared/ChatboxInput";
import VoiceRecorderPreview from "../component/shared/VoiceRecorderPreview";
import HeaderArrow from "../component/shared/HeaderArrow";
import ImageComposer from "../component/shared/ImageComposer";
import { CallContext, CALL_TYPES } from "../context/CallContext";
import useCall from "../hooks/useCall";
import { Phone, Video, ImageUpIcon, Mic, SendHorizonal, ImageIcon, FileIcon, VideoIcon } from "lucide-react";
import { useNavigate, useParams } from 'react-router-dom';
import { usePageActive } from '../context/PageActivity';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/useSocket';
import axiosBase from "../utils/axiosBase";
import moment from "moment";
import toast from 'react-hot-toast';


const ChatBox = ({ userId: propUserId }) => {
  const { initiateCall: initiateCallFromContext, currentCall } = React.useContext(CallContext);
  const { initiateAudioCall, initiateVideoCall } = useCall();
  const [replyTo, setReplyTo] = useState(null);
  const [showMenu, setShowMenu] = useState(false);
  const [showBlockConfirm, setShowBlockConfirm] = useState(false);
  const [blocking, setBlocking] = useState(false);
  const params = useParams();
  const navigate = useNavigate();
  const { user, sidebarOpen } = useAuth();
  const userId = propUserId || params.userId || user?._id;
  const { socket, connected, onlineUsers } = useSocket();

  const { 
    setLastSeenMessageForChat, 
    updateConversationLastMessage, 
    clearUnreadForChat, 
    getConvoByOtherUser, 
    setActiveChatId, 
    refetchConversations  
  } = useMessageSeen();


  // 1. INITIALIZE FROM LOCAL STORAGE
  // Use a state initializer that depends on userId
const [messages, setMessages] = useState([]);

   useEffect(() => {
    const cached = localStorage.getItem(`chat_history_${userId}`);
    setMessages(cached ? JSON.parse(cached) : []);
  }, [userId]);

  // Input ref for focusing
  const inputRef = useRef(null);



  // Only show loading if we have zero cached messages
/*   const [loading, setLoading] = useState(messages.length === 0);
 */  const [sending, setSending] = useState(false);
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(true); // loading now only affects empty fetch, not initial display
  const dropdownRef = useRef(null);
  // ... other states (image, audio, etc.)

  const [showScrollButton, setShowScrollButton] = useState(true);
  /* const [text, setText] = useState("");  */
  const [image, setImage] = useState(null);
  const [lastActive, setLastActive] = useState(null)
  const [audioURL, setAudioURL] = useState(null);
  const [recording, setRecording] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [recordTime, setRecordTime] = useState(0);
  const [typingUser, setTypingUser] = useState(false);
  const [chatId, setChatId] = useState(null);
  const [receiver, setReceiver] = useState(null);
  /* const [loading, setLoading] = useState(true); */
  const [typingUserFromId, setTypingUserFromId] = useState(null);
  const [currentImageIndex, setCurrentImageIndex] = useState(0);
  const [selectedMedia, setSelectedMedia] = useState(null);
  const [showMediaViewer, setShowMediaViewer] = useState(false);
  const [showMediaDropdown, setShowMediaDropdown] = useState(false);
  const { currentTheme, setCurrentTheme, getEffectiveTheme } = useTheme();
  const chatIdRef = useRef(null);

// ✅ ADD THIS — keep ref in sync whenever chatId changes
useEffect(() => {
    chatIdRef.current = chatId;
}, [chatId]);

  const getPendingMessages = useCallback((otherUserId) => {
    try {
      return JSON.parse(localStorage.getItem(`pending_messages_${otherUserId}`)) || [];
    } catch {
      return [];
    }
  }, []);

  const savePendingMessages = useCallback((otherUserId, msgs) => {
    try {
      localStorage.setItem(`pending_messages_${otherUserId}`, JSON.stringify(msgs));
    } catch (e) {
      console.warn("Failed to persist pending messages:", e);
    }
  }, []);

  const upsertPendingMessage = useCallback((otherUserId, msg) => {
    const stored = getPendingMessages(otherUserId);
    const idx = stored.findIndex((m) => m._id === msg._id);
    if (idx >= 0) stored[idx] = msg;
    else stored.push(msg);
    savePendingMessages(otherUserId, stored);
  }, [getPendingMessages, savePendingMessages]);

  const removePendingMessage = useCallback((otherUserId, msgId) => {
    const stored = getPendingMessages(otherUserId).filter((m) => m._id !== msgId);
    savePendingMessages(otherUserId, stored);
  }, [getPendingMessages, savePendingMessages]);

    const replacePendingMessageId = useCallback((otherUserId, oldId, updatedMsg) => {
    const stored = getPendingMessages(otherUserId).filter((m) => m._id !== oldId);
    stored.push(updatedMsg);
    savePendingMessages(otherUserId, stored);
  }, [getPendingMessages, savePendingMessages]);

    const reconcilePendingWithServer = useCallback((pending, serverMessages) => {
    const serverIds = new Set(serverMessages.map((m) => String(m._id)));
    const now = Date.now();
    const STUCK_SENDING_TTL_MS = 2 * 60 * 1000; // 2 minutes

    return pending
      .filter((p) => !serverIds.has(String(p._id)))
      .filter((p) => {
        const fuzzyMatch = serverMessages.some(
          (sm) =>
            sm.from_user_id === p.from_user_id &&
            (sm.text || "") === (p.text || "") &&
            sm.message_type === p.message_type &&
            Math.abs(new Date(sm.createdAt) - new Date(p.createdAt)) < 30_000
        );
        return !fuzzyMatch;
      })
      .map((p) => {
       if (p.status === "sending" && now - new Date(p.createdAt).getTime() > STUCK_SENDING_TTL_MS) {
          return { ...p, status: "failed", failed: true };
        }
        return p;
      });
  }, []);

  const resendInFlightRef = useRef(new Set());
  const MAX_AUTO_RETRIES = 5;

  // Apply saved theme on mount to restore on page refresh
  useEffect(() => {
    if (chatContainerRef.current) {
      // Resolve "Match device" / light / dark to the real theme first.
      applyThemeVars(themeVarsFor(getEffectiveTheme()), chatContainerRef.current);
    }
  }, [currentTheme, getEffectiveTheme]);

  const sendSound = useRef(new Audio("/sounds/send.mp3"));
  const receiveSound = useRef(new Audio("/sounds/receive.mp3"));

  /* scroll logic */
  const lastScrollTop = useRef(0);
  const scrollStopTimeout = useRef(null);

  const scrollDirectionRef = useRef("down");
  const scrollStoppedRef = useRef(false);
  const containerRef = useRef(null);
  const chatContainerRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const audioStreamRef = useRef(null);
  const audioChunksRef = useRef([]);
  const recordTimerRef = useRef(null);
  const pausedTimeRef = useRef(0);
  const recordingStartRef = useRef(null);
  const lastPauseTimeRef = useRef(null);
  const typingTimeoutRef = useRef(null);
  const imageInputRef = useRef(null);
  const fileInputRef = useRef(null);
  const videoInputRef = useRef(null);
  const showMenuRef = useRef(null);
  const isPausedRef = useRef(false);
  const mediaDropdownRef = useRef(null);
  const MAX_RECORD_TIME = 60;
  const placeholders = ["Say hi 👋", "Send a quick note...", "Type your message...", "What's on your mind?", "Write a reply...", "Start the conversation 💬", "Drop a thought here ✨", "Share your idea 💡",];
  const [placeholderIndex, setPlaceholderIndex] = useState(0);
  /* const [sending, setSending] = useState(false); */
  const hasInitialScrolledRef = useRef(false);
  const recordingMimeRef = useRef("audio/webm"); 
  //==================chnage placeholderfs ===============
  useEffect(() => {
    const interval = setInterval(() => {
      setPlaceholderIndex(prev => (prev + 1) % placeholders.length);
    }, 20000);
    return () => clearInterval(interval);
  }, []);

  const handleMediaSelect = (type) => {
    setShowMediaDropdown(false);
    if (type === "image" && imageInputRef.current) imageInputRef.current.click();
    if (type === "file" && fileInputRef.current) fileInputRef.current.click();
    if (type === "video" && videoInputRef.current) videoInputRef.current.click();
  };


  // Track if user is near bottom


  // Scroll-to-bottom when clicking the scroll button
  const scrollToMessage = (messageId) => {
    console.log("📬 ChatBox: scrollToMessage called with", messageId);
    
    // Try first with getElementById (most reliable)
    let messageEl = document.getElementById(`msg_${messageId}`);
    
    // If not found, try with querySelector on container
    if (!messageEl && containerRef.current) {
      messageEl = containerRef.current.querySelector(`[data-message-id="${messageId}"]`);
    }
    
    if (messageEl) {
      messageEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      // Add a temporary highlight effect
      messageEl.classList.add('message-highlight');
      setTimeout(() => {
        messageEl.classList.remove('message-highlight');
      }, 2000);
      console.log("📬 ChatBox: Message found and scrolling to", messageId);
    } else {
      console.log("📬 ChatBox: Message element not found for", messageId);
    }
  };

  // Scroll to original message being replied to
  // If not in DOM, load older messages automatically
  const scrollToReplyMessage = useCallback(async (replyToMessage) => {
    if (!containerRef.current || !replyToMessage || !replyToMessage._id) return;

    console.log("📬 ChatBox: scrollToReplyMessage called with", replyToMessage._id);

    const replyId = replyToMessage._id;
    const container = containerRef.current;

    // First, check if the message is already in the DOM
    let messageEl = container.querySelector(`[data-message-id="${replyId}"]`) || document.getElementById(`msg_${replyId}`);

    if (messageEl) {
      // Message exists in DOM - scroll to it with highlight
      messageEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      messageEl.classList.add('message-highlight');
      setTimeout(() => {
        messageEl.classList.remove('message-highlight');
      }, 2000);
      return;
    }

    // Message not in DOM - need to load older messages
    // Find the oldest message timestamp to use for pagination
    const oldestMessage = messages.length > 0
      ? messages.reduce((oldest, msg) =>
        new Date(msg.createdAt) < new Date(oldest.createdAt) ? msg : oldest
      )
      : null;

    const oldestTimestamp = oldestMessage ? new Date(oldestMessage.createdAt).toISOString() : null;

    // Show loading indicator (could add a state for this)
    console.log('Loading older messages to find reply...');

    try {
      // Fetch older messages - using the chat room API with before parameter
      const response = await axiosBase.get(`/api/chat/room?user1=${user?._id}&user2=${userId}&before=${oldestTimestamp}&limit=50`);

      if (response.data?.messages && response.data.messages.length > 0) {
        // Add new messages to the existing ones (prepend since they're older)
        const olderMessages = response.data.messages;
        olderMessages.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));

        setMessages(prev => {
          // Check if any of the new messages are already in the array
          const existingIds = new Set(prev.map(m => m._id));
          const newMessages = olderMessages.filter(m => !existingIds.has(m._id));
          return [...newMessages, ...prev];
        });

        // After messages are loaded, try to scroll to the target message again
        setTimeout(() => {
          messageEl = container.querySelector(`[data-message-id="${replyId}"]`);
          if (messageEl) {
            messageEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
            messageEl.classList.add('message-highlight');
            setTimeout(() => {
              messageEl.classList.remove('message-highlight');
            }, 2000);
          } else {
            // If still not found, try loading more (recursive approach with limit)
            console.log('Message still not found, may need more loading...');
          }
        }, 100);
      } else {
        console.log('No more older messages available');
      }
    } catch (err) {
      console.error('Error loading older messages:', err);
    }
  }, [containerRef, messages, user?._id, userId]);

  const scrollToBottom = () => {
    if (containerRef.current) {
      const container = containerRef.current;
      // Simply scroll to the full scrollHeight to reach true bottom
      container.scrollTo({
        top: container.scrollHeight,
        behavior: "smooth"
      })
    }
  };


  //================= REMOVING FILES DROPDOWN ===============
  useEffect(() => {
    function handleClickOutside(event) {
      // Check if click is inside the header dropdown menu
      if (showMenuRef.current && !showMenuRef.current.contains(event.target)) {
        setShowMenu(false);
      }
      // Check if click is inside media dropdown
      if (mediaDropdownRef.current && !mediaDropdownRef.current.contains(event.target)) {
        setShowMediaDropdown(false);
      }
      // Check if click is inside any theme dropdown portal (rendered outside the main DOM)
      const themeDropdowns = document.querySelectorAll('.theme-dropdown-portal');
      const isInsideThemeDropdown = Array.from(themeDropdowns).some(
        portal => portal.contains(event.target)
      );
      if (isInsideThemeDropdown) {
        return; // Don't close the header menu when clicking inside theme dropdown
      }
    }

    // Attach the listener
    document.addEventListener("mousedown", handleClickOutside);

    // Cleanup on unmount
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);



  // While the Messages page is hidden in the background this chat isn't
  // "open": its messages count as unread and notify as usual.
  const pageActive = usePageActive();
  useEffect(() => {
    if (!chatId || !pageActive) return;
    setActiveChatId(chatId);
    clearUnreadForChat(chatId);
    // Opening the chat clears its pending lock-screen notifications.
    navigator.serviceWorker?.controller?.postMessage({ type: "CLEAR_CHAT_NOTIFICATIONS", chatId });
    return () => {
      setActiveChatId(null);
    };
  }, [chatId, pageActive, setActiveChatId, clearUnreadForChat]);

  // ===================== NEAR BOTTOM SCROLL DETECTION =====================
  // Ref to track if user is near bottom (used for scroll button visibility)
  const isUserNearBottomRef = useRef(true);
  // Ref to track if user is actively scrolling (to prevent auto-scroll bounce)
  const isUserScrollingRef = useRef(false);
  // Timeout ref for debouncing scroll stop
  const scrollActivityTimeoutRef = useRef(null);

  useEffect(() => {
    if (!containerRef.current) return;

    const container = containerRef.current;

    const checkNearBottom = () => {
      // Use a smaller threshold - show button when user scrolls just a few pixels away
      // This ensures the button appears quickly when user scrolls up
      const threshold = 50; // pixels from bottom to consider "near"
      const scrollPosition = container.scrollTop + container.clientHeight;
      const scrollHeight = container.scrollHeight;

      // User is near bottom if they're within threshold of the bottom
      isUserNearBottomRef.current = scrollPosition >= scrollHeight - threshold;

      // Show scroll button when NOT near bottom (i.e., user has scrolled up)
      setShowScrollButton(!isUserNearBottomRef.current);
    };

    container.addEventListener("scroll", checkNearBottom);
    checkNearBottom(); // initial check

    return () => container.removeEventListener("scroll", checkNearBottom);
  }, []);

  useEffect(() => {
    if (!containerRef.current) return;

    const el = containerRef.current;

    const handleScroll = () => {
      // Mark that user is actively scrolling
      isUserScrollingRef.current = true;
      
      // Clear any existing timeout
      if (scrollActivityTimeoutRef.current) {
        clearTimeout(scrollActivityTimeoutRef.current);
      }
      
      // Set a timeout to mark scrolling as stopped after user stops for 300ms
      scrollActivityTimeoutRef.current = setTimeout(() => {
        isUserScrollingRef.current = false;
      }, 300);

      const currentTop = el.scrollTop;

      const isDown = currentTop > lastScrollTop.current;
      lastScrollTop.current = currentTop;

      scrollDirectionRef.current = isDown ? "down" : "up";

      if (scrollStopTimeout.current) {
        clearTimeout(scrollStopTimeout.current);
      }

      scrollStoppedRef.current = false;

      scrollStopTimeout.current = setTimeout(() => {
         scrollStoppedRef.current = true;
      }, 1500);
    };

    el.addEventListener("scroll", handleScroll);

    return () => {
      el.removeEventListener("scroll", handleScroll);
      if (scrollStopTimeout.current) clearTimeout(scrollStopTimeout.current);
      if (scrollActivityTimeoutRef.current) clearTimeout(scrollActivityTimeoutRef.current);
    };
  }, []);









  // eslint-disable-line //======================== FETCH RECEIVER + CHAT =========================== 
  useEffect(() => {
    if (!user || !userId) return;

    const fetchData = async () => {
       if (localStorage.getItem(`blocked_${userId}`) === 'true') {
        setLoading(false);
        return;
      }
      try {
        // Try to get cached chatId first as fallback
        const cachedChatId = localStorage.getItem(`chatId_${userId}`);
        if (cachedChatId) {
          setChatId(cachedChatId);
        }

        const [receiverRes, chatRes] = await Promise.all([
          axiosBase.get(`/api/user/${userId}`),
          axiosBase.get(`/api/chat/room?user1=${user?._id}&user2=${userId}`),
        ]);

        setReceiver(receiverRes.data.user || null);
        setLastActive(receiverRes.data.user?.lastActiveAt || null);

        // REPLACE the entire doubled block with this clean version:
if (chatRes.data?.room) {
  const roomId = chatRes.data.room._id;
  setChatId(roomId);
  localStorage.setItem(`chatId_${userId}`, roomId);
  refetchConversations(); // ✅ re-sync sidebar counts from backend
}

if (Array.isArray(chatRes.data?.messages)) {
          const serverMessages = [...chatRes.data.messages];
          serverMessages.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
          const pending = getPendingMessages(userId);
          const stillPending = reconcilePendingWithServer(pending, serverMessages);

          const merged = [...serverMessages, ...stillPending].sort(
            (a, b) => new Date(a.createdAt) - new Date(b.createdAt)
          );

          localStorage.setItem(`chat_history_${userId}`, JSON.stringify(merged));
          setMessages(merged);

          if (stillPending.length !== pending.length) {
            savePendingMessages(userId, stillPending);
          }
      }

        // This is now handled by the intersection observer
        // clearUnread(userId);
      } catch (err) {
        console.error("❌ Error fetching chat:", err);
        const cached = localStorage.getItem(`chat_history_${userId}`);
        if (cached) {
          try { setMessages(JSON.parse(cached)); } catch {}
        }
      }finally {
    // ✅ Always set loading to false when done — success OR failure
    setLoading(false);
  }
    };

    fetchData();
    
  }, [user, userId]);





  // eslint-disable-line // =========================== SOCKET CONNECTION =========================== 
useEffect(() => {
    if (!socket || !user) return;

    const handleMessageRead = ({ messageId, reader }) => {
      setMessages((prev) =>
        prev.map((m) => (m._id === messageId ? { ...m, status: "seen" } : m))
      );
    };

// ✅ Server now sends lastActiveAt directly in the userOffline event
    // No API call needed — use it directly to update receiver
    const handleUserOffline = ({ userId: offlineUserId, lastActiveAt }) => {
      if (!receiver) return;
      if (offlineUserId?.toString() !== receiver._id?.toString()) return;
      setReceiver(prev =>
        prev ? { ...prev, lastActiveAt: lastActiveAt || new Date().toISOString() } : prev
      );
    };

    // ✅ FIX: When the person comes online, update receiver too
    // so "Online" shows immediately without waiting for any fetch
    const handleUserOnline = ({ userId: onlineUserId }) => {
      if (!receiver) return;
      if (onlineUserId?.toString() !== receiver._id?.toString()) return;
      // onlineUsers Set is already updated by SocketContext.
      // We just need getStatusText to re-run — it depends on onlineUsers
      // which already changed, so this is automatic. Nothing to do here.
    };

    const handleReceiveMessage = (newMsg) => {
        setMessages(prev => {
            const tempIndex = prev.findIndex(m => m._id === newMsg.tempId);
            if (tempIndex !== -1) {
                const updated = [...prev];
                updated[tempIndex] = { ...newMsg, status: "delivered" };
                return updated;
            }
            if (prev.some(m => m._id === newMsg._id)) return prev;
            return [...prev, newMsg];
        });

        if (isUserNearBottomRef.current) {
            requestAnimationFrame(() => scrollToBottom());
        }
        if (soundsEnabled()) {
          receiveSound.current.currentTime = 0;
          receiveSound.current.play().catch(() => {});
        }
    };

const handleTypingFrom = ({ from_user_id, chatId: typingChatId }) => {
    if (typingChatId && chatIdRef.current && 
        typingChatId.toString() !== chatIdRef.current.toString()) {
      return;
    }
    setTypingUser(true);
    setTypingUserFromId(from_user_id);
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
        setTypingUser(false);
        setTypingUserFromId(null);
    }, 2000);
};

  // ✅ FIX-3a: Listen to socket directly — no window event
    // SocketContext no longer dispatches window events (fix 2) so this is the only path
    const handleDirectReceiveMessage = (msg) => {
      if (!msg?._id) return;
      if (msg.chatId?.toString() !== chatIdRef.current?.toString()) return;
      if (msg.from_user_id === user._id) return;
      handleReceiveMessage(msg);
    };

    // newMessageAlert fires when socket is NOT joined to the room
    // Still need to handle it in case joinRoom hasn't fired yet on first load
    const handleNewMessageAlertSocket = (data) => {
      const { from_user_id, chatId: alertChatId, message } = data;
      if (!message?._id) return;
      if (alertChatId?.toString() !== chatIdRef.current?.toString()) return;
      if (from_user_id === user._id) return;
      handleReceiveMessage(message);
    };

    // ✅ FIX-3b: Real-time block/unblock from the other person
    const handleYouWereBlocked = ({ blockedBy }) => {
      if (blockedBy?.toString() === userId?.toString()) {
        setIsBlocked(true);
        setMessages([]);
      }
    };
    const handleYouWereUnblocked = ({ unblockedBy }) => {
      if (unblockedBy?.toString() === userId?.toString()) {
        setIsBlocked(false);
      }
    };

 socket.on("typing", handleTypingFrom);
    socket.on("messageRead", handleMessageRead);
    socket.on("receiveMessage", handleDirectReceiveMessage);
    socket.on("newMessageAlert", handleNewMessageAlertSocket);
    socket.on("youWereBlocked", handleYouWereBlocked);
    socket.on("youWereUnblocked", handleYouWereUnblocked);
    socket.on("userOffline", handleUserOffline);

    return () => {
      socket.off("typing", handleTypingFrom);
      socket.off("messageRead", handleMessageRead);
      socket.off("receiveMessage", handleDirectReceiveMessage);
      socket.off("newMessageAlert", handleNewMessageAlertSocket);
      socket.off("youWereBlocked", handleYouWereBlocked);
      socket.off("youWereUnblocked", handleYouWereUnblocked);
      socket.off("userOffline", handleUserOffline);
    };
  }, [socket, user, receiver]);
  // FIXED: Stable Online / Last Seen Status
const getStatusText = useMemo(() => {
    if (!receiver) return "";

    // Priority 1: Real-time socket online status
    if (onlineUsers.has(receiver._id?.toString())) {
      return "Online";
    }

    // Priority 2: Last active timestamp — always show it, never just "Offline"
    if (!receiver.lastActiveAt) return "Offline";

    const lastSeen = new Date(receiver.lastActiveAt);
    const now = new Date();
    const diffMs = now - lastSeen;
    const diffSecs = Math.floor(diffMs / 1000);
    const diffMins = Math.floor(diffSecs / 60);
    const diffHours = Math.floor(diffMins / 60);
    const diffDays = Math.floor(diffHours / 24);

    // Grace period — treat very recent activity as online
    if (diffSecs < 60) {
      return "Last seen just now";
    }

    // Within the last hour — show minutes
    if (diffMins < 60) {
      return `Last seen ${diffMins} min${diffMins > 1 ? 's' : ''} ago`;
    }

    // Within today — show time as HH:MM am/pm
    const lastSeenDate = lastSeen.toDateString();
    const todayDate = now.toDateString();
    const yesterdayDate = new Date(now - 86400000).toDateString();

    const timeStr = lastSeen.toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });

    if (lastSeenDate === todayDate) {
      return `Last seen today at ${timeStr}`;
    }

    if (lastSeenDate === yesterdayDate) {
      return `Last seen yesterday at ${timeStr}`;
    }

    // Within the last 7 days — show day name + time
    if (diffDays < 7) {
      const dayName = lastSeen.toLocaleDateString([], { weekday: 'long' });
      return `Last seen ${dayName} at ${timeStr}`;
    }

    // Older than 7 days — show full date + time
    const dateStr = lastSeen.toLocaleDateString([], {
      month: 'short',
      day: 'numeric',
      year: diffDays > 365 ? 'numeric' : undefined,
    });
    return `Last seen ${dateStr} at ${timeStr}`;

  }, [receiver, onlineUsers]);

  // eslint-disable-line //====================FAILED MESSAGE ====================/ // 
  // =========================== JOIN ROOM =========================== 
  useEffect(() => {
    if (chatId && connected && socket) {
      socket.emit("joinRoom", chatId);
    }
  }, [chatId, connected, socket]);


  // ======================== SEND MESSAGE ====================== 
  const sendMessage = async (overrideText = null) => {
    const currentText = (overrideText !== null) ? overrideText : text;
    if (!currentText && !image && !audioURL) return;
 
    setText("");
    setReplyTo(null); 
    const message_type = audioURL ? "audio" : image ? "image" : "text";
    const tempId = "temp_" + Date.now();

    // Build reply object with complete info
    const replyInfo = replyTo ? {
      _id: replyTo._id,
      text: replyTo.text,
      from_user_id: replyTo.from_user_id,
      message_type: replyTo.message_type
    } : null;

    const tempMsg = {
      _id: tempId,
      chatId,
      from_user_id: user?._id,
      to_user_id: userId,
      text: currentText || "",
      replyTo: replyInfo,
      message_type,
      media_url: audioURL || (image ? URL.createObjectURL(image) : ""),
      createdAt: new Date().toISOString(),
      sending: true,
      status: "sending",
    };

    // optimistic UI
    setMessages((p) => [...p, tempMsg]);
    upsertPendingMessage(userId, tempMsg);

try {
      setSending(true);
      const hasMedia = !!image || !!audioURL;

      let payload;
      let headers = { Accept: "application/json" };

      if (hasMedia) {
        const formData = new FormData();
        formData.append("chatId", chatId || "");
        formData.append("from_user_id", user?._id);
        formData.append("to_user_id", userId);
        formData.append("text", tempMsg.text);
        formData.append("tempId", tempId);
        formData.append("replyTo", replyTo ? replyTo._id : null);
        if (image) formData.append("media", image, image.name || `image_${Date.now()}`);
        if (audioURL) {
          const blob = await fetch(audioURL).then(r => r.blob());
          let ext = blob.type === "audio/webm" ? "webm" : "";
          formData.append("media", blob, `audio_${Date.now()}.${ext}`);
        }
        payload = formData;
      } else {
        // ✅ FIX: plain text messages no longer pay the multipart-parsing tax.
        payload = {
          chatId: chatId || "",
          from_user_id: user?._id,
          to_user_id: userId,
          text: tempMsg.text,
          tempId,
          replyTo: replyTo ? replyTo._id : null,
        };
        headers["Content-Type"] = "application/json";
      }

      requestAnimationFrame(() => {
        scrollToBottom();
      });

      const res = await axiosBase.post("/api/chat/message", payload, {
        headers,
        withCredentials: true,
      });
      const serverMsg = res.data.message;
      setMessages((prev) => prev.map((m) =>
        m._id === tempId ?
          {
            ...serverMsg, status: onlineUsers.has(userId) ?
              "delivered" : "sent"
          } : m));
      removePendingMessage(userId, tempId);
      setImage(null); setAudioURL(null);
      setSending(false);
      if (soundsEnabled()) {
        sendSound.current.currentTime = 0;
        sendSound.current.play().catch(() => { }); // catch avoids console errors if autoplay blocked
      }

      // optionally emit socket event if your backend expects it // 
      socket?.emit('sendMessage', serverMsg);
      
      // 🔴 CRITICAL: Update the conversation's lastMessage to trigger re-sort in Messages.jsx
      // This ensures the chat jumps to top immediately and the list re-sorts
      if (chatId) {
        updateConversationLastMessage(chatId, serverMsg);
      }
    }
    catch (err) {
      console.error("❌ sendMessage error:", err);
      const failedMsg = { ...tempMsg, failed: true, status: "failed", retryCount: 0 };
      setMessages((p) => p.map((m) => (m._id === tempId ? failedMsg : m)));
      upsertPendingMessage(userId, failedMsg); // ✅ scoped to this chat, replaces the "sending" entry
      setSending(false);
    }
    finally {
      setSending(false)
      console.log("setting sending to false", sending)
    }
  };
  // ============================== RESEND MESSAGE ========================= 
const resendMessage = useCallback(async (failedMsg) => {
    if (!failedMsg || !failedMsg.failed) return;
    if (resendInFlightRef.current.has(failedMsg._id)) return; // already retrying this one
    resendInFlightRef.current.add(failedMsg._id);

    const { text, message_type, media_url, _id: tempId, replyTo: originalReplyTo, retryCount = 0 } = failedMsg;
    const newTempId = "temp_" + Date.now();

    // ✅ FIX: use the message's OWN original reply, not whatever is currently
    // sitting in the compose box's replyTo state — those are unrelated, and
    // using the live one could attach the wrong reply link (or drop it).
    const replyInfo = originalReplyTo?._id || null;

    const resendingMsg = { ...failedMsg, status: "sending", failed: false, _id: newTempId, retryCount };

    setMessages((prev) => prev.map((m) => (m._id === tempId ? resendingMsg : m)));
    replacePendingMessageId(userId, tempId, resendingMsg);

    try {
      const formData = new FormData();
      formData.append("chatId", chatId || "");
      formData.append("from_user_id", user?._id);
      formData.append("to_user_id", userId);
      formData.append("text", text || "");
      formData.append("tempId", newTempId);
      formData.append("replyTo", replyInfo || "");
      if (message_type === "image" && media_url) {
        const blob = await fetch(media_url).then((r) => r.blob());
        formData.append("media", blob, `image_${Date.now()}.jpg`);
      } else if (message_type === "audio" && media_url) {
        const blob = await fetch(media_url).then((r) => r.blob());
        formData.append("media", blob, `audio_${Date.now()}.mp3`);
      }

      const res = await axiosBase.post("/api/chat/message", formData, {
        headers: { Accept: "application/json" },
        withCredentials: true,
      });

      const serverMsg = res.data.message;
      requestAnimationFrame(() => scrollToBottom());

      setMessages((prev) =>
        prev.map((m) =>
          m._id === newTempId
            ? { ...serverMsg, status: onlineUsers.has(userId) ? "delivered" : "sent" }
            : m
        )
      );
      removePendingMessage(userId, newTempId); // ✅ confirmed, drop from outbox
    } catch (err) {
      console.error("❌ resendMessage error:", err);
      const nextRetryCount = retryCount + 1;
      const rerFailedMsg = {
        ...resendingMsg,
        failed: true,
        status: "failed",
        retryCount: nextRetryCount,
        autoRetryExhausted: nextRetryCount >= MAX_AUTO_RETRIES,
      };
      setMessages((prev) => prev.map((m) => (m._id === newTempId ? rerFailedMsg : m)));
      replacePendingMessageId(userId, newTempId, rerFailedMsg);
    } finally {
      resendInFlightRef.current.delete(failedMsg._id);
      resendInFlightRef.current.delete(newTempId);
    }
  }, [chatId, user, userId, onlineUsers, scrollToBottom, replacePendingMessageId, removePendingMessage]);

// ✅ Auto-flush: retry failed messages for this chat automatically — once
    useEffect(() => {
    if (!userId || !connected) return;

    const flushOutbox = () => {
      const pending = getPendingMessages(userId);
      const retryable = pending.filter(
        (m) => m.status === "failed" && (m.retryCount || 0) < MAX_AUTO_RETRIES
      );
      retryable.forEach((m) => resendMessage(m));
    };

    flushOutbox();

    window.addEventListener("socketReconnected", flushOutbox);
    return () => window.removeEventListener("socketReconnected", flushOutbox);
  }, [userId, connected, getPendingMessages, resendMessage]);

  // ======================== SEARCH IN CHAT ======================
  const [showSearchModal, setShowSearchModal] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  
  const handleSearchResultClick = (msg) => {
    // Close modal and clear search state
    setShowSearchModal(false);
    setSearchQuery('');
    setSearchResults([]);
    
    // Scroll to the selected message with a small delay to ensure DOM is ready
    setTimeout(() => {
      scrollToMessage(msg._id);
    }, 100);
  };

  // ======================== CLEAR CHAT ======================
  const [clearing, setClearing] = useState(false);
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  
  const handleClearChat = async () => {
    console.log("📌 Clear Chat: starting...");
    setClearing(true);
    toast.loading("Clearing chat...", { id: "clearChat" });
    try {
      await axiosBase.delete(`/api/chat/${chatId}/messages`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      console.log("📌 Clear Chat: success");
      setMessages([]);
      localStorage.removeItem(`chat_history_${userId}`);
      setShowMenu(false);
      setShowClearConfirm(false);
      toast.success("Chat cleared successfully", { id: "clearChat" });
    } catch (err) {
      console.error("📌 Clear Chat: failed -", err.response?.data?.message || err.message);
      // Still clear locally even if API fails
      setMessages([]);
      localStorage.removeItem(`chat_history_${userId}`);
      setShowMenu(false);
      setShowClearConfirm(false);
      toast.error(err.response?.data?.message || "Failed to clear chat – please try again", { id: "clearChat" });
    } finally {
      setClearing(false);
    }
  };

  // ======================== MUTE NOTIFICATIONS ======================
  const [muting, setMuting] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  
  const handleMuteNotifications = async () => {
    setMuting(true);
    try {
      await axiosBase.post(`/api/chat/${chatId}/mute`, 
        { muted: !isMuted },
        { headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } }
      );
      setIsMuted(!isMuted);
      setShowMenu(false);
      alert(isMuted ? "Notifications unmuted." : "Notifications muted for this chat.");
    } catch (err) {
      console.error("Error muting notifications:", err);
      alert("Failed to update notification settings.");
    } finally {
      setMuting(false);
    }
  };

  // ======================== REPORT USER ======================
  const [showReportConfirm, setShowReportConfirm] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [reportReason, setReportReason] = useState('');
  
  const handleReportUser = async () => {
    if (!reportReason.trim()) {
      toast.error("Please select a reason for reporting");
      return;
    }
    console.log("📌 Report User: starting...");
    setReporting(true);
    toast.loading("Sending report...", { id: "reportUser" });
    try {
      await axiosBase.post(`/api/user/report/${receiver._id}`, 
        { reason: reportReason },
        { headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } }
      );
      console.log("📌 Report User: success");
      setShowMenu(false);
      setShowReportConfirm(false);
      setReportReason('');
      toast.success("Report sent. Thank you! We will review it.", { id: "reportUser" });
    } catch (err) {
      console.error("📌 Report User: failed -", err.response?.data?.message || err.message);
      setShowMenu(false);
      setShowReportConfirm(false);
      setReportReason('');
      toast.error(err.response?.data?.message || err.message || "Report failed", { id: "reportUser" });
    } finally {
      setReporting(false);
    }
  };

// ======================== BLOCK USER ======================
// Check if this user is already blocked on mount
const [isBlocked, setIsBlocked] = useState(() => {
  return localStorage.getItem(`blocked_${userId}`) === 'true';
});
useEffect(() => {
  if (!isBlocked || !userId || receiver) return;
  axiosBase.get(`/api/user/${userId}`)
    .then(res => setReceiver(res.data.user || null))
    .catch(() => {}); // silent fail — username display is optional
}, [isBlocked, userId, receiver]);

const handleBlockUser = async () => {
  const targetId = receiver?._id || userId;
  if (!targetId) return;


  const alreadyBlocked = isBlocked;
  const actionLabel = alreadyBlocked ? "Unblocking" : "Blocking";

  setBlocking(true);
  toast.loading(`${actionLabel} user...`, { id: "blockUser" });
  try {
    const res = await axiosBase.post(`/api/user/block/${targetId}`, {});
    const wasBlocked = res.data?.blocked; // true = now blocked, false = now unblocked

  if (wasBlocked) {
      setMessages([]);
      localStorage.removeItem(`chat_history_${userId}`);
      localStorage.removeItem(`chatId_${userId}`);
      localStorage.setItem(`blocked_${userId}`, 'true');
      setIsBlocked(true);
      // ✅ FIX-3b: notify the blocked user's client in real time
      if (socket) {
        socket.emit("userBlocked", {
          blockedUserId: targetId,
          blockerUserId: user._id,
        });
      }
      toast.success(`${receiver?.username || 'User'} has been blocked`, { id: "blockUser" });
      setShowMenu(false);
      setShowBlockConfirm(false);
      setTimeout(() => navigate(-1), 1500);
    } else {
      localStorage.removeItem(`blocked_${userId}`);
      setIsBlocked(false);
      // ✅ FIX-3b: notify the unblocked user's client in real time
      if (socket) {
        socket.emit("userUnblocked", {
          unblockedUserId: targetId,
          unblockerUserId: user._id,
        });
      }
      toast.success(`${receiver?.username || 'User'} has been unblocked`, { id: "blockUser" });
      setShowMenu(false);
      setShowBlockConfirm(false);
    }
  } catch (err) {
    const isNetworkErr = !err?.response || err.code === 'ERR_NETWORK';
    setShowMenu(false);
    setShowBlockConfirm(false);
    toast.error(
      isNetworkErr
        ? "Could not connect to server. Please check your internet and try again."
        : err?.response?.data?.message || "Action failed. Please try again.",
      { id: "blockUser" }
    );
  } finally {
    setBlocking(false);
  }
};

  // ========================= AUDIO RECORD ==========================
const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      audioStreamRef.current = stream;
      setRecording(true);
      setIsPaused(false);
      isPausedRef.current = false;
      pausedTimeRef.current = 0;
      audioChunksRef.current = [];
      setRecordTime(0);

      const SUPPORTED_MIME = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/ogg;codecs=opus",
        "audio/ogg",
        "audio/mp4",
      ].find((t) => MediaRecorder.isTypeSupported(t)) ?? "";

      const recorderOptions = SUPPORTED_MIME ? { mimeType: SUPPORTED_MIME } : {};
      mediaRecorderRef.current = new MediaRecorder(stream, recorderOptions);
      recordingMimeRef.current = mediaRecorderRef.current.mimeType || SUPPORTED_MIME || "audio/webm";
      console.log("🎙️ Recording with MIME:", recordingMimeRef.current);

      mediaRecorderRef.current.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorderRef.current.onstop = () => {
        const blob = new Blob(audioChunksRef.current, { type: recordingMimeRef.current });
        if (blob.size > 0) {
          if (audioURL) {
            URL.revokeObjectURL(audioURL);
          }
          setAudioURL(URL.createObjectURL(blob));
        } else {
          console.error("Voice recording produced an empty file.");
          setAudioURL(null);
        }

        setRecording(false);
        setIsPaused(false);
        isPausedRef.current = false;

        if (audioStreamRef.current) {
          audioStreamRef.current.getTracks().forEach((track) => track.stop());
          audioStreamRef.current = null;
        }
      };

      mediaRecorderRef.current.onerror = (event) => {
        console.error("MediaRecorder error:", event);
        setRecording(false);
        setIsPaused(false);
        isPausedRef.current = false;
        if (audioStreamRef.current) {
          audioStreamRef.current.getTracks().forEach((track) => track.stop());
          audioStreamRef.current = null;
        }
      };

      recordingStartRef.current = Date.now();
      lastPauseTimeRef.current = null;

      recordTimerRef.current = setInterval(() => {
        if (!isPausedRef.current && recordingStartRef.current) {
          const elapsed = Math.floor(
            (Date.now() - recordingStartRef.current - pausedTimeRef.current) / 1000
          );
          setRecordTime(elapsed);
          if (elapsed >= MAX_RECORD_TIME) {
            stopRecording();
          }
        }
      }, 100);

      mediaRecorderRef.current.start(1000);
    } catch (err) {
      console.error("Mic error:", err);
      if (err?.name === "NotAllowedError" || err?.name === "PermissionDeniedError") {
        alert("Microphone access was denied. Please allow microphone access to record voice messages.");
      }
      setRecording(false);
      setIsPaused(false);
      isPausedRef.current = false;
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
    clearInterval(recordTimerRef.current);
    setRecording(false);
    setIsPaused(false);
    isPausedRef.current = false;
  };

  const togglePause = () => {
    if (!mediaRecorderRef.current) return;
    if (mediaRecorderRef.current.state === "inactive") return;

    if (isPausedRef.current) {
      const pauseDuration = Date.now() - (lastPauseTimeRef.current || Date.now());
      pausedTimeRef.current += pauseDuration;
      lastPauseTimeRef.current = null;
      mediaRecorderRef.current.resume();
      isPausedRef.current = false;
      setIsPaused(false);
    } else {
      lastPauseTimeRef.current = Date.now();
      mediaRecorderRef.current.pause();
      isPausedRef.current = true;
      setIsPaused(true);
    }
  };

  useEffect(() => {
    return () => {
      clearInterval(recordTimerRef.current);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        mediaRecorderRef.current.stop();
      }
      if (audioStreamRef.current) {
        audioStreamRef.current.getTracks().forEach((track) => track.stop());
        audioStreamRef.current = null;
      }
    };
  }, []);

  // =========================== HELPERS ========================== 
const sortedMessages = useMemo(
    () => [...messages].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt)),
    [messages]
  );

  const imageMessages = useMemo(
    () => sortedMessages.filter(m => m.message_type === "image" && m.media_url),
    [sortedMessages]
  );

  const formatTime = useCallback(
    (iso) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    []
  );
  // Input bar height / spacing
  const INPUT_BAR_HEIGHT_PX = 96;
  // a safe height accounting for padding and potential previews 


  useEffect(() => {
    if (
      loading === false &&
      containerRef.current &&
      sortedMessages.length > 0 &&
      !hasInitialScrolledRef.current
    ) {
      // Let ChatMessagesFull handle initial scroll to last seen message
      // This ensures we scroll to the correct position after seenManager fetches last seen
      hasInitialScrolledRef.current = true;
    }
  }, [loading, sortedMessages.length]);

  // Auto-scroll to bottom when new messages are added
      const initialScrollDoneRef = useRef(false);

      useEffect(() => {
        if (!containerRef.current || sortedMessages.length === 0) return;

        // ✅ On first load, always jump to bottom instantly — no smooth scroll
        // This ensures the user sees latest messages immediately on mount
        if (!initialScrollDoneRef.current) {
          initialScrollDoneRef.current = true;
          containerRef.current.scrollTop = containerRef.current.scrollHeight;
          return;
        }

        // ✅ After first load, only auto-scroll if user is near bottom and not actively scrolling
        if (isUserScrollingRef.current) return;

        const container = containerRef.current;
        const isNearBottom = container.scrollTop + container.clientHeight >= container.scrollHeight - 100;
        if (isNearBottom) {
          containerRef.current.scrollTo({
            top: containerRef.current.scrollHeight,
            behavior: "smooth"
          });
        }
      }, [sortedMessages]);
// ✅ Reset scroll state when switching chats
useEffect(() => {
  initialScrollDoneRef.current = false;
}, [userId]);



  // ========================= LAST SEEN & ONLINE STATUS =========================
  // Format last seen properly - fix "Active a few seconds ago" bug
  const formatLastSeen = (lastActiveIso) => {
    if (!lastActiveIso) return "Online";
    
    const lastSeen = new Date(lastActiveIso);
    const now = new Date();
    const diffMs = now - lastSeen;
    const diffSecs = Math.floor(diffMs / 1000);
    const diffMins = Math.floor(diffSecs / 60);
    const diffHours = Math.floor(diffMins / 60);
    const diffDays = Math.floor(diffHours / 24);
    const diffWeeks = Math.floor(diffDays / 7);
    const diffMonths = Math.floor(diffDays / 30);

    // Only show "Active X ago" if within 5 minutes (prevent false "Active now")
    if (diffSecs < 60) {
      return "Online";
    } else if (diffMins < 60) {
      return `Last seen ${diffMins} min${diffMins > 1 ? 's' : ''} ago`;
    } else if (diffHours < 24) {
      return `Last seen ${diffHours} hour${diffHours > 1 ? 's' : ''} ago`;
    } else if (diffDays < 7) {
      return `Last seen ${diffDays} day${diffDays > 1 ? 's' : ''} ago`;
    } else if (diffWeeks < 4) {
      return `Last seen ${diffWeeks} week${diffWeeks > 1 ? 's' : ''} ago`;
    } else {
      return `Last seen ${diffMonths} month${diffMonths > 1 ? 's' : ''} ago`;
    }
  };

  //========================================RETURN HEADER
  //===========================================
  const renderHeader = () => {
    if (loading) {
      return (
        <div className="flex items-center gap-3 p-3 bg-multi-gradient text-white">
          <div className="w-12 h-12 rounded-full shimmer" />
          <div className="flex-1">
            <div className="h-4 w-32 shimmer rounded mb-2" />
            <div className="h-3 w-20 shimmer rounded" />
          </div>
        </div>
      );
    }

    if (!receiver) {
      return (
        <div className="flex items-center justify-center p-4 text-gray-700 gap-3">
          <span><div className="loader"></div></span>
        </div>
      );
    }


    // When chat is empty
    if (receiver && sortedMessages.length === 0) {
      return (
        <div className="flex flex-col items-center justify-center p-4 text-center">
          <div className="mb-2 title">
            <ProfileAvatar user={receiver} size={48} />
          </div>
          <p className="font-medium">{receiver.name}</p>
          <p className="text-sm text-gray-600">Start a conversation 💬</p>
        </div>
      );
    }

    // When messages exist
    return (
      <div className="flex items-center justify-between p-3 shadow-sm sticky top-0 z-20"
        style={{
          background: 'var(--color-6)',
          borderBottom: '1px solid rgba(0,0,0,0.08)'
        }}>
        <div className="flex items-center gap-3">
          <HeaderArrow sidebarOpen={sidebarOpen} navigate={navigate} />
          <div onClick={() => navigate(`/profile/${receiver._id}`)} className="cursor-pointer relative">
            <ProfileAvatar user={receiver} size={48} />
            {onlineUsers.has(receiver._id?.toString()) && (
              <span className="absolute bottom-0 right-0 w-3 h-3 bg-green-500 border-2 border-white rounded-full"></span>
            )}
          </div>
          <div className="flex flex-col">
            <p className="font-semibold text-gray-900 text-sm">{receiver.username}</p>
          {getStatusText ? (
              <span className="text-xs text-gray-500">{getStatusText}</span>
            ) : null}
            </div>
        </div>
        <div className="flex items-center gap-2 relative">
          {/* Audio Call Button - WhatsApp Style */}
          <button
            onClick={(e) => {
              e.stopPropagation();
              console.log("🎙️ Audio Call Button Clicked!");
              console.log("📋 Receiver Info:", receiver);
              if (receiver?._id) {
                console.log("✅ Calling audio to:", receiver._id, receiver.name);
                initiateAudioCall(receiver._id, receiver.name, receiver.profilePicUrl || receiver.profile_picture || null);
              } else {
                console.error("❌ No receiver ID found!");
              }
            }}
            className="p-2.5 rounded-full transition-all duration-200 hover:bg-green-100 active:scale-90 text-green-600"
            aria-label="Audio call"
            title="Voice call"
          >
            <Phone size={20} />
          </button>

          {/* Video Call Button - WhatsApp Style */}
          <button
            onClick={(e) => {
              e.stopPropagation();
              console.log("📹 Video Call Button Clicked!");
              console.log("📋 Receiver Info:", receiver);
              if (receiver?._id) {
                console.log("✅ Calling video to:", receiver._id, receiver.name);
                initiateVideoCall(receiver._id, receiver.name, receiver.profilePicUrl || receiver.profile_picture || null);
              } else {
                console.error("❌ No receiver ID found!");
              }
            }}
            className="p-2.5 rounded-full transition-all duration-200 hover:bg-green-100 active:scale-90 text-green-600"
            aria-label="Video call"
            title="Video call"
          >
            <Video size={20} />
          </button>

          {/* Three-dot button */}
          <button
            onClick={(e) => {
              e.stopPropagation();
              setShowMenu(true);
            }}

            className="p-2.5 rounded-full transition-all duration-200 hover:bg-black/5 active:scale-90 text-gray-600"
            aria-label="More options"
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="12" r="1" />
              <circle cx="12" cy="5" r="1" />
              <circle cx="12" cy="19" r="1" />
            </svg>
          </button>

          {/* Dropdown */}
          {showMenu && (
            <>
              {/* click-outside overlay */}
              <div
                className="fixed inset-0 z-40"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowMenu(false);
                }}
              />


              <div
                ref={showMenuRef}
                className="fixed right-4 top-6 w-56 z-[100] animate-in fade-in zoom-in duration-150 origin-top-right"

                style={{
                  background: "rgba(255, 255, 255, 0.95)",
                  backdropFilter: "blur(16px)",
                  WebkitBackdropFilter: "blur(16px)",
                  borderRadius: "18px",
                  overflow: "visible",
                  border: "1px solid rgba(255, 255, 255, 0.5)",
                  boxShadow:
                    "0 10px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1)",
                }}
              >
                <div className="p-1.5 flex flex-col gap-1">

                  {/* ================= Appearance ================= */}
                  <div className="px-3 py-2 text-[10px] font-bold text-gray-400 uppercase tracking-widest">
                    Appearance
                  </div>

                  <div 
                    onClick={(e) => e.stopPropagation()}
                    style={{ overflow: 'visible', position: 'static', pointerEvents: 'auto' }}
                  >
                    <div className="rounded-xl hover:bg-white/40 transition-colors inline-block">
                      <ThemeDropdown containerRef={chatContainerRef} />
                    </div>
                  </div>

                  <div className="h-[1px] bg-gray-200/50 my-1 mx-2" />

                  {/* ================= Chat Actions ================= */}
                  <div className="px-3 py-2 text-[10px] font-bold text-gray-400 uppercase tracking-widest">
                    Chat
                  </div>

                  {/* View Profile */}
                  <button
                    onClick={() => {
                      navigate(`/profile/${receiver._id}`);
                      setShowMenu(false);
                    }}
                    className="flex items-center gap-3 px-3 py-2.5 text-sm font-medium text-gray-700 hover:bg-white/40 rounded-xl transition"
                  >
                    <span className="w-2 h-2 rounded-full bg-[var(--primary-color)]" />
                    View Profile
                  </button>

                  {/* Search Chat */}
                  <button
                    onClick={() => {
                      setShowSearchModal(true);
                      setShowMenu(false);
                    }}
                    className="flex items-center gap-3 px-3 py-2.5 text-sm font-medium text-gray-700 hover:bg-white/40 rounded-xl transition"
                  >
                    <span className="w-2 h-2 rounded-full bg-blue-400" />
                    Search in Chat
                  </button>

                  {/* Clear Chat */}
                  <button
                    onClick={() => {
                      setShowClearConfirm(true);
                      setShowMenu(false);
                    }}
                    disabled={clearing}
                    className="flex items-center gap-3 px-3 py-2.5 text-sm font-medium text-gray-700 hover:bg-white/40 rounded-xl transition disabled:opacity-50"
                  >
                    <span className="w-2 h-2 rounded-full bg-blue-400" />
                    {clearing ? 'Clearing...' : 'Clear Chat'}
                  </button>

                  <div className="h-[1px] bg-gray-200/50 my-1 mx-2" />

                  {/* ================= Privacy & Safety ================= */}
                  <div className="px-3 py-2 text-[10px] font-bold text-gray-400 uppercase tracking-widest">
                    Privacy
                  </div>

                  {/* Mute Notifications */}
                  <button
                    onClick={handleMuteNotifications}
                    disabled={muting}
                    className="flex items-center gap-3 px-3 py-2.5 text-sm font-medium text-gray-700 hover:bg-white/40 rounded-xl transition disabled:opacity-50"
                  >
                    <span className="w-2 h-2 rounded-full bg-yellow-400" />
                    {muting ? 'Updating...' : isMuted ? 'Unmute Notifications' : 'Mute Notifications'}
                  </button>

                  {/* Block User */}
                  <button
                    onClick={() => {
                      setShowBlockConfirm(true);
                      setShowMenu(false);
                    }}
                    className="flex items-center gap-3 px-3 py-2.5 text-sm font-medium text-red-600 hover:bg-red-50/50 rounded-xl transition"
                  >
                      <span className={`w-2 h-2 rounded-full ${isBlocked ? 'bg-orange-400' : 'bg-red-500'}`} />
                      {isBlocked ? 'Unblock User' : 'Block User'}
                  </button>

                  {/* Report User */}
                  <button
                    onClick={() => {
                      setShowReportConfirm(true);
                      setShowMenu(false);
                    }}
                    className="flex items-center gap-3 px-3 py-2.5 text-sm font-medium text-red-500 hover:bg-red-50/50 rounded-xl transition"
                  >
                    <span className="w-2 h-2 rounded-full bg-red-400" />
                    Report User
                  </button>


                </div>

              </div>
            </>
          )}

{/* Block / Unblock User Confirmation Dialog */}
{showBlockConfirm && (
  <>
    <div
      className="fixed inset-0 bg-black/50 z-[90]"
      onClick={() => setShowBlockConfirm(false)}
    />
    <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-[100] w-full max-w-sm">
      <div className="bg-white rounded-2xl shadow-2xl p-6 mx-4">
        <h3 className="text-lg font-semibold text-gray-900 mb-2">
          {isBlocked
            ? `Unblock ${receiver?.username || 'User'}?`
            : `Block ${receiver?.username || 'User'}?`}
        </h3>
        <p className="text-sm text-gray-600 mb-4">
          {isBlocked
            ? `Unblocking ${receiver?.username || 'this user'} will allow them to contact you again and restore your connection.`
            : `Blocking ${receiver?.username || 'this user'} will prevent them from contacting you. You can unblock them at any time.`}
        </p>
        <div className="flex gap-3 justify-end">
          <button
            onClick={() => setShowBlockConfirm(false)}
            className="px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100 rounded-lg transition"
          >
            Cancel
          </button>
          <button
            onClick={handleBlockUser}
            disabled={blocking}
            className={`px-4 py-2 text-sm font-medium text-white rounded-lg transition disabled:opacity-50 ${
              isBlocked
                ? 'bg-orange-500 hover:bg-orange-600'
                : 'bg-red-500 hover:bg-red-600'
            }`}
          >
            {blocking
              ? isBlocked ? 'Unblocking...' : 'Blocking...'
              : isBlocked ? 'Unblock User' : 'Block User'}
          </button>
        </div>
      </div>
    </div>
  </>
)}

          {/* Clear Chat Confirmation Dialog */}
          {showClearConfirm && (
            <>
              <div
                className="fixed inset-0 bg-black/50 z-[90]"
                onClick={() => setShowClearConfirm(false)}
              />
              <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-[100] w-full max-w-sm">
                <div className="bg-white rounded-2xl shadow-2xl p-6 mx-4">
                  <h3 className="text-lg font-semibold text-gray-900 mb-2">
                    Clear Chat History?
                  </h3>
                  <p className="text-sm text-gray-600 mb-4">
                    This will permanently delete all messages in this conversation. This action cannot be undone.
                  </p>
                  <div className="flex gap-3 justify-end">
                    <button
                      onClick={() => setShowClearConfirm(false)}
                      className="px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100 rounded-lg transition"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={handleClearChat}
                      disabled={clearing}
                      className="px-4 py-2 text-sm font-medium text-white bg-red-500 hover:bg-red-600 rounded-lg transition disabled:opacity-50"
                    >
                      {clearing ? 'Clearing...' : 'Clear Chat'}
                    </button>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* Report User Dialog */}
          {showReportConfirm && (
            <>
              <div
                className="fixed inset-0 bg-black/50 z-[90]"
                onClick={() => { setShowReportConfirm(false); setReportReason(''); }}
              />
              <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-[100] w-full max-w-sm">
                <div className="bg-white rounded-2xl shadow-2xl p-6 mx-4">
                  <h3 className="text-lg font-semibold text-gray-900 mb-2">
                    Report {receiver?.username || 'User'}
                  </h3>
                  <p className="text-sm text-gray-600 mb-4">
                    Why are you reporting this user?
                  </p>
                  <div className="space-y-2 mb-4">
                    {[
                      { id: 'spam', label: 'Spam or misleading' },
                      { id: 'harassment', label: 'Harassment or bullying' },
                      { id: 'inappropriate', label: 'Inappropriate content' },
                      { id: 'fake', label: 'Fake account' },
                      { id: 'other', label: 'Other' }
                    ].map((reason) => (
                      <label key={reason.id} className="flex items-center gap-3 p-2 hover:bg-gray-50 rounded-lg cursor-pointer">
                        <input
                          type="radio"
                          name="reportReason"
                          value={reason.id}
                          checked={reportReason === reason.id}
                          onChange={(e) => setReportReason(e.target.value)}
                          className="w-4 h-4 text-red-500"
                        />
                        <span className="text-sm text-gray-700">{reason.label}</span>
                      </label>
                    ))}
                  </div>
                  <div className="flex gap-3 justify-end">
                    <button
                      onClick={() => { setShowReportConfirm(false); setReportReason(''); }}
                      className="px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100 rounded-lg transition"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={handleReportUser}
                      disabled={reporting || !reportReason}
                      className="px-4 py-2 text-sm font-medium text-white bg-red-500 hover:bg-red-600 rounded-lg transition disabled:opacity-50"
                    >
                      {reporting ? 'Reporting...' : 'Submit Report'}
                    </button>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* Search Chat Modal */}
          {showSearchModal && (
            <>
              <div
                className="fixed inset-0 bg-black/50 z-[90]"
                onClick={() => { setShowSearchModal(false); setSearchQuery(''); setSearchResults([]); }}
              />
              <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-[100] w-full max-w-md">
                <div className="bg-white rounded-2xl shadow-2xl p-4 mx-4">
                  <h3 className="text-lg font-semibold text-gray-900 mb-3">
                    Search in Chat
                  </h3>
                  <div className="flex gap-2 mb-3">
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => {
                        const value = e.target.value;
                        setSearchQuery(value);
                        if (value.trim()) {
                          const query = value.toLowerCase();
                          const results = messages.filter(msg =>
                            (msg.text || msg.message || '') && (msg.text || msg.message || '').toLowerCase().includes(query)
                          );
                          setSearchResults(results);
                        } else {
                          setSearchResults([]);
                        }
                      }}
                      placeholder="Search messages..."
                      className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
                      autoFocus
                    />
                  </div>
                  {searchResults.length > 0 && (
                    <div className="max-h-60 overflow-y-auto space-y-2">
                      {searchResults.map((msg, idx) => (
                        <div
                          key={msg._id || idx}
                          onClick={() => handleSearchResultClick(msg)}
                          className="p-2 hover:bg-gray-50 rounded-lg cursor-pointer"
                        >
                          <p className="text-sm text-gray-700 truncate">{msg.text || msg.message || ''}</p>
                          <p className="text-xs text-gray-400">
                            {msg.from_user_id === user?._id ? 'You' : receiver?.username} • {moment(msg.createdAt).format('MMM D, h:mm A')}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                  {searchQuery && searchResults.length === 0 && (
                    <p className="text-sm text-gray-500 text-center py-4">No messages found</p>
                  )}
                  <button
                    onClick={() => { setShowSearchModal(false); setSearchQuery(''); setSearchResults([]); }}
                    className="mt-3 w-full px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100 rounded-lg transition"
                  >
                    Close
                  </button>
                </div>
              </div>
            </>
          )}

        </div>
      </div>

    );
  };


  // ============================= sidebar widht ==============
const sidebarWidthRef = useRef(0);

  useEffect(() => {
    let ro;
    const updateSidebarWidth = () => {
      try {
        const el = document.querySelector('.sidebar-root') ||
          document.querySelector('#sidebar') ||
          document.querySelector('.sidebar');
        if (!el) {
          sidebarWidthRef.current = 0;
          return;
        }
        const rect = el.getBoundingClientRect();
        sidebarWidthRef.current = Math.round(rect.width);
      } catch (e) {
        sidebarWidthRef.current = 0;
      }
    };

    updateSidebarWidth();

    try {
      const el = document.querySelector('.sidebar-root') ||
        document.querySelector('#sidebar') ||
        document.querySelector('.sidebar');
      if (el && typeof ResizeObserver !== 'undefined') {
        ro = new ResizeObserver(() => updateSidebarWidth());
        ro.observe(el);
      }
    } catch (e) {}

    const onResize = () => updateSidebarWidth();
    window.addEventListener('resize', onResize);
    const t = setTimeout(updateSidebarWidth, 120);

    return () => {
      window.removeEventListener('resize', onResize);
      clearTimeout(t);
      if (ro && ro.disconnect) ro.disconnect();
    };
  }, [sidebarOpen]);


  // =========================== RETURN UI =========================== 
  // Fixed heights for header and input to ensure consistent layout
  const HEADER_HEIGHT = 60;
  const INPUT_HEIGHT = 90; // Account for input height + safe area insets + border radius

  // State to track visual viewport height (for mobile keyboard handling)
  // State to track visual viewport height (for mobile keyboard handling)
  const [viewportHeight, setViewportHeight] = useState(0);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const updateHeight = () => {
      if (window.visualViewport) {
        setViewportHeight(window.visualViewport.height);
      } else {
        setViewportHeight(window.innerHeight);
      }
    };

    // Set initial height
    updateHeight();

    // Listen for visual viewport resize (mobile keyboard)
    if (window.visualViewport) {
      window.visualViewport.addEventListener("resize", updateHeight);
    }

    // Fallback window resize
    window.addEventListener("resize", updateHeight);

    return () => {
      if (window.visualViewport) {
        window.visualViewport.removeEventListener("resize", updateHeight);
      }
      window.removeEventListener("resize", updateHeight);
    };
  }, []);


  // Handle visual viewport changes (mobile keyboard appearance)
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleVisualViewportChange = () => {
      if (window.visualViewport) {
        setViewportHeight(window.visualViewport.height);
      }
    };

    // Also listen for window resize as fallback
    const handleResize = () => {
      setViewportHeight(window.innerHeight);
    };

    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', handleVisualViewportChange);
    }
    window.addEventListener('resize', handleResize);

    return () => {
      if (window.visualViewport) {
        window.visualViewport.removeEventListener('resize', handleVisualViewportChange);
      }
      window.removeEventListener('resize', handleResize);
    };
  }, []);

  

  return (
    <div
      ref={chatContainerRef}
      className="chatbox-container"
    >
      {/* Header - sticky at top within flex container */}
      {!showMediaViewer &&
         (
          <ChatboxHeader sidebarOpen={sidebarOpen} sidebarWidth={208}>
            {renderHeader()}
          </ChatboxHeader>
        )
      }

      {/* Messages Container - scrollable area between header and input */}
      <div
        ref={containerRef}
        className="chatbox-messages"
      >
        {
              isBlocked ?
              (  <div className="flex flex-col items-center justify-center min-h-[60vh] text-center px-6">
    <div className="bg-white p-8 rounded-2xl shadow-md max-w-sm w-full">
      <div className="flex justify-center mb-4">
        <svg xmlns="http://www.w3.org/2000/svg" className="h-14 w-14 text-orange-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636" />
        </svg>
      </div>
      <h2 className="text-lg font-semibold text-gray-800 mb-2">User Blocked</h2>
      <p className="text-sm text-gray-600 mb-6">
        You have blocked {receiver?.username || 'this user'}. Unblock them to resume chatting.
      </p>
      <button
        onClick={handleBlockUser}
        disabled={blocking}
        className="bg-orange-500 text-white px-6 py-2 rounded-full font-medium hover:bg-orange-600 transition-all disabled:opacity-50"
      >
        {blocking ? 'Unblocking...' : 'Unblock User'}
      </button>
    </div>
  </div>
) 
//               :
//            loading ? (
//   <div
//     className="flex flex-col w-full h-full select-none overflow-hidden"
//     style={{ background: 'var(--color-6, #e6ebfa)' }}
//   >
//     {/* Messages skeleton area */}
//     <div className="flex-1 overflow-hidden p-4">
//       <div className="space-y-4 max-w-4xl mx-auto px-2">

//         {/* Date separator skeleton */}
//         <div className="flex justify-center my-3">
//           <div
//             className="chat-skeleton-pulse"
//             style={{ width: 80, height: 22, borderRadius: 12 }}
//           />
//         </div>

//         {[
//           { side: 'end',   widths: [180, 120] },
//           { side: 'start', widths: [240, 160] },
//           { side: 'start', widths: [140] },
//           { side: 'end',   widths: [200] },
//           { side: 'end',   widths: [260, 100] },
//           { side: 'start', widths: [180, 220, 120] },
//           { side: 'end',   widths: [150] },
//           { side: 'start', widths: [200, 160] },
//           { side: 'end',   widths: [120, 80] },
//           { side: 'start', widths: [240] },
//         ].map((row, idx) => (
//           <div
//             key={idx}
//             className={`flex flex-col gap-1 items-${row.side} mb-4`}
//           >
//             {row.widths.map((w, i) => (
//               <div
//                 key={i}
//                 className="chat-skeleton-bubble"
//                 style={{
//                   width: w,
//                   height: i === 0 && row.widths.length > 1 ? 36 : 28,
//                   borderRadius: row.side === 'end'
//                     ? '18px 18px 4px 18px'
//                     : '18px 18px 18px 4px',
//                   background: row.side === 'end'
//                     ? 'rgba(var(--primary-rgb), 0.15)'   /* matches var(--primary) tint */
//                     : 'rgba(255, 255, 255, 0.85)', /* matches var(--white) bubbles */
//                   boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
//                 }}
//               />
//             ))}
//             {/* Timestamp skeleton */}
//             <div
//               className="chat-skeleton-pulse"
//               style={{
//                 width: 42,
//                 height: 10,
//                 borderRadius: 6,
//                 marginTop: 2,
//                 alignSelf: row.side === 'end' ? 'flex-end' : 'flex-start',
//               }}
//             />
//           </div>
//         ))}

//         {/* A fake image bubble */}
//         <div className="flex justify-end mb-4">
//           <div
//             className="chat-skeleton-bubble"
//             style={{
//               width: 180,
//               height: 140,
//               borderRadius: '14px 14px 4px 14px',
//               background: 'rgba(var(--primary-rgb), 0.12)',
//             }}
//           />
//         </div>

//         {/* A fake audio bubble */}
//         <div className="flex justify-start mb-4">
//           <div
//             className="chat-skeleton-bubble"
//             style={{
//               width: 200,
//               height: 44,
//               borderRadius: '22px 22px 22px 4px',
//               background: 'rgba(255,255,255,0.85)',
//               display: 'flex',
//               alignItems: 'center',
//               gap: 10,
//               padding: '0 14px',
//             }}
//           >
//             <div className="chat-skeleton-pulse" style={{ width: 28, height: 28, borderRadius: '50%', flexShrink: 0 }} />
//             <div className="chat-skeleton-pulse" style={{ flex: 1, height: 6, borderRadius: 4 }} />
//             <div className="chat-skeleton-pulse" style={{ width: 28, height: 10, borderRadius: 4 }} />
//           </div>
//         </div>

//       </div>
//     </div>

//     {/* Input bar skeleton — matches your actual input bar */}
//     <div
//       style={{
//         padding: '12px 16px',
//         borderTop: '1px solid rgba(0,0,0,0.06)',
//         background: 'var(--white, #ffffff)',
//         display: 'flex',
//         alignItems: 'center',
//         gap: 10,
//       }}
//     >
//       <div className="chat-skeleton-pulse" style={{ width: 36, height: 36, borderRadius: '50%' }} />
//       <div className="chat-skeleton-pulse" style={{ flex: 1, height: 42, borderRadius: 22 }} />
//       <div className="chat-skeleton-pulse" style={{ width: 36, height: 36, borderRadius: '50%' }} />
//       <div className="chat-skeleton-pulse" style={{ width: 42, height: 42, borderRadius: '50%' }} />
//     </div>

//     <style>{`
//       .chat-skeleton-pulse {
//         background: linear-gradient(
//           90deg,
//           rgba(180, 195, 230, 0.4) 25%,
//           rgba(210, 220, 245, 0.7) 50%,
//           rgba(180, 195, 230, 0.4) 75%
//         );
//         background-size: 300% 100%;
//         animation: chat-skeleton-sweep 1.6s ease-in-out infinite;
//         flex-shrink: 0;
//       }
//       .chat-skeleton-bubble {
//         background-size: 300% 100%;
//         animation: chat-skeleton-sweep 1.6s ease-in-out infinite;
//         flex-shrink: 0;
//       }
//       @keyframes chat-skeleton-sweep {
//         0%   { background-position: 100% 0; }
//         100% { background-position: -100% 0; }
//       }
//     `}</style>
//   {loading ? (
//   <div
//     className="flex flex-col w-full h-full select-none overflow-hidden"
//     style={{ background: 'var(--color-6, #e6ebfa)' }}
//   >
//     {/* Messages area */}
//     <div className="flex-1 overflow-hidden p-4">
//       <div className="space-y-6 max-w-4xl mx-auto px-2">

//         {/* Date separator */}
//         <div className="flex justify-center my-4">
//           <div className="skeleton-date" />
//         </div>

//         {[
//           { side: 'end',   widths: [180, 120], hasTail: true },
//           { side: 'start', widths: [240, 160] },
//           { side: 'start', widths: [140] },
//           { side: 'end',   widths: [200] },
//           { side: 'end',   widths: [260, 100], hasTail: true },
//           { side: 'start', widths: [180, 220, 120] },
//           { side: 'end',   widths: [150] },
//           { side: 'start', widths: [200, 160] },
//           { side: 'end',   widths: [120, 80] },
//           { side: 'start', widths: [240] },
//         ].map((row, idx) => (
//           <div
//             key={idx}
//             className={`flex ${row.side === 'start' ? 'justify-start' : 'justify-end'} group`}
//           >
//             <div className={`flex flex-col gap-1 items-${row.side === 'start' ? 'start' : 'end'} max-w-[75%]`}>
//               {/* Avatar for received messages */}
//               {row.side === 'start' && (
//                 <div className="skeleton-avatar mb-1" />
//               )}

//               {row.widths.map((w, i) => (
//                 <div
//                   key={i}
//                   className={`skeleton-bubble ${row.side}`}
//                   style={{
//                     width: w,
//                     height: i === 0 && row.widths.length > 1 ? 38 : 30,
//                     borderRadius: row.side === 'end'
//                       ? '18px 18px 4px 18px'
//                       : '18px 18px 18px 4px',
//                   }}
//                 />
//               ))}

//               {/* Timestamp */}
//               <div className="skeleton-timestamp" />
//             </div>
//           </div>
//         ))}

//         {/* Image bubble */}
//         <div className="flex justify-end">
//           <div className="skeleton-bubble end" style={{ width: 190, height: 160, borderRadius: '14px 14px 4px 14px' }} />
//         </div>

//         {/* Audio bubble */}
//         <div className="flex justify-start">
//           <div className="skeleton-bubble start flex items-center gap-3" style={{ width: 220, height: 52, borderRadius: '22px 22px 22px 4px', padding: '0 16px' }}>
//             <div className="skeleton-avatar" style={{ width: 32, height: 32 }} />
//             <div className="flex-1 space-y-1.5">
//               <div className="skeleton-pulse h-1.5 rounded" style={{ width: '85%' }} />
//               <div className="skeleton-pulse h-1.5 rounded" style={{ width: '60%' }} />
//             </div>
//             <div className="skeleton-pulse h-3 w-10 rounded" />
//           </div>
//         </div>

//       </div>
//     </div>

//     {/* Input bar */}
//     <div className="px-4 py-3 border-t border-[var(--border-color,#e5e7eb)] bg-[var(--white,#ffffff)] flex items-center gap-3">
//       <div className="skeleton-avatar" style={{ width: 40, height: 40 }} />
//       <div className="skeleton-pulse flex-1 h-11 rounded-full" />
//       <div className="skeleton-avatar" style={{ width: 40, height: 40 }} />
//       <div className="skeleton-avatar" style={{ width: 40, height: 40 }} />
//     </div>

//     <style jsx>{`
//       .skeleton-pulse,
//       .skeleton-bubble,
//       .skeleton-date,
//       .skeleton-avatar,
//       .skeleton-timestamp {
//         background: linear-gradient(
//           90deg,
//           var(--color-6, #e6ebfa) 25%,
//           var(--color-4, #d1d9f0) 50%,
//           var(--color-6, #e6ebfa) 75%
//         );
//         background-size: 300% 100%;
//         animation: skeleton-shimmer 1.8s ease-in-out infinite;
//         border-radius: 9999px;
//       }

//       .skeleton-bubble {
//         box-shadow: 0 1px 2px rgba(0, 0, 0, 0.06);
//         animation: skeleton-shimmer 1.8s ease-in-out infinite;
//       }

//       .skeleton-bubble.start {
//         background: var(--white, #ffffff);
//       }

//       .skeleton-bubble.end {
//         background: var(--primary, #2f5bd8);
//         opacity: 0.15;
//       }

//       .skeleton-avatar {
//         width: 28px;
//         height: 28px;
//         border-radius: 50%;
//         flex-shrink: 0;
//       }

//       .skeleton-date {
//         width: 92px;
//         height: 22px;
//         border-radius: 12px;
//       }

//       .skeleton-timestamp {
//         width: 48px;
//         height: 11px;
//         border-radius: 6px;
//         margin-top: 4px;
//         opacity: 0.6;
//       }

//       @keyframes skeleton-shimmer {
//         0%   { background-position: 200% 0; }
//         100% { background-position: -200% 0; }
//       }
//     `}</style>
//   </div>
// ) : null}</div>
// )
          : receiver && sortedMessages.length === 0 ?
            (
              <>
                {/* Empty state - properly centered */}
                <div className="chat-empty-state"
                //  style={{ minHeight: 'calc(100vh - 150px)' }}
                >
                  <div className="bg-white/90 p-8 rounded-2xl shadow-md max-w-sm w-full">
                    <div className="flex justify-center mb-4">
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-14 w-14 text-[var(--input-accent)] animate-bounce" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5} > 
                        <path strokeLinecap="round" strokeLinejoin="round" d="M8 10h8M8 14h5m-1 7a9 9 0 110-18 9 9 0 010 18z" /> 
                      </svg>
                    </div> 
                    <h2 className="text-lg font-semibold text-gray-800 mb-2">
                      No messages yet 💬
                    </h2>
                    <p className="text-sm text-gray-600 mb-6">
                      Start a new conversation by sending your first message.
                    </p>
                    <button onClick={() => sendMessage("hello")}
                      className="bg-[var(--primary)] text-white px-6 py-2 rounded-full font-medium hover:opacity-90 transition-all" >
                      ✍️ Say Hello </button>
                  </div>
                </div>
              </>
            ) :
            sortedMessages.length > 0 ? (
              <ChatMessagesFull
                messages={sortedMessages}
                setMessages={setMessages}
                chatId={chatId}
                scrollDirection={scrollDirectionRef}
                scrollStopped={scrollStoppedRef}
                containerRef={containerRef}
                user={user}
                resendMessage={resendMessage}
                imageMessages={imageMessages}
                setCurrentImageIndex={setCurrentImageIndex}
                currentImageIndex={currentImageIndex}
                setShowMediaViewer={setShowMediaViewer}
                showMediaViewer={showMediaViewer} 
                formatTime={formatTime}
                typingUser={typingUser}
                typingUserFromId={typingUserFromId}
                scrollToBottom={scrollToBottom}
                scrollToMessage={scrollToMessage}
                scrollToReplyMessage={scrollToReplyMessage}
                showScrollButton={showScrollButton}
                setReplyTo={setReplyTo}
                receiver={receiver}
                inputRef={inputRef}
              />
            )
             :
                (
                // ✅ FIX: Only show error if loading is fully done AND no receiver found
                // While loading=true, show nothing (skeleton/spinner handles it above)
                loading ? (
                  <div className="flex items-center justify-center min-h-[60vh]">
                    <div className="loader"></div>
                  </div>
                ) : (
                <div className="flex flex-col items-center justify-center min-h-screen bg-gradient-to-br 
              from-gray-100 to-gray-200 text-center px-6 animate-fadeIn">
                  <div className="bg-white p-8 rounded-2xl shadow-md max-w-sm w-full">
                    <div className="flex justify-center mb-4">
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-14 w-14 text-red-500 animate-bounce" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5} > <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /> </svg>
                    </div>
                    <h2 className="text-lg font-semibold text-gray-800 mb-2"> Unable to fetch your messages 😔
                    </h2>
                    <p className="text-sm text-gray-600 mb-6"> It seems there was a problem connecting to the server. Please check your internet connection or try refreshing this page. </p>
                    <button onClick={() => window.location.reload()}
                      className="bg-[var(--input-accent)] text-white px-6 py-2 rounded-full 
                      font-medium hover:opacity-90 transition-all btn" > 🔄 Retry </button>
                  </div>
                </div>
                )
              )
        }
      {/* Extra padding so last message isn't hidden under input */}
      </div >



      {/* Input — aligned to messages column (max-w-4xl) and fixed to bottom */}
      {!showMediaViewer  ?  
      <ChatboxInput sidebarOpen={sidebarOpen} sidebarWidth={225}>
        {replyTo && (
          <div className="reply-bar">
            <div className="reply-bar-content">
              <div className="reply-bar-label">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M3 10h10a8 8 0 0 1 8 8v4M3 10l6 6M3 10l6-6" />
                </svg>
                Replying to {replyTo.from_user_id === user?._id ? 'yourself' : (replyTo.name || 'message')}
              </div>
              <div className="reply-bar-text">
                {replyTo.text || (replyTo.message_type === 'image' ? '📷 Image' : replyTo.message_type === 'audio' ? '🎤 Audio' : 'Message')}
              </div>
            </div>
            <button
              onClick={() => setReplyTo(null)}
              className="reply-bar-close"
              title="Close reply"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <path d="M18 6L6 18M6 6l12 12" />
              </svg>
            </button>
          </div>
        )}

        <div className="input-container">
          {!recording && !audioURL && !(image instanceof File) && (
            <textarea
              ref={inputRef}
              id="chatInput"
              className="input-field"
              placeholder={placeholders[placeholderIndex] || ""}
              value={typeof text === "string" ? text : ""}
              rows={1}
              onFocus={() => setPlaceholderIndex(0)}
              onChange={(e) => {
                const val = e.target.value;
                setText(val);
                e.target.style.height = "auto";
                const newHeight = Math.min(e.target.scrollHeight, 100);
                e.target.style.height = `${newHeight}px`;
                if (socket && chatId && user?._id)
                  socket.emit("typing", { chatId, from_user_id: user?._id });
              }}
              onKeyDown={async (e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  if (text.trim() !== "") {
                    await sendMessage();
                    setText("");
                    e.target.style.height = "auto";
                  }
                }
              }}
            />
          )}

          {image instanceof File && (
            <div className="flex flex-wrap gap-3 pl-2">
              {image && (
                <div className="image-preview">
                  {/* <img
                    src={URL.createObjectURL(image)}
                    alt="Selected"
                    style={{ maxWidth: "120px", maxHeight: "120px", borderRadius: "12px" }}
                  />
                  <button
                    onClick={() => setImage(null)}
                    className="image-preview-remove"
                    title="Remove image"
                  >
                    ×
                  </button> */}
                </div>
              )}
            </div>
          )}

          {/* Input controls - buttons and actions */}
          <div className="input-controls">
            {!recording && !audioURL && !(image instanceof File) && (
              <div className="input-group">
                <div className="relative">
                  {/* ATTACH MEDIA BUTTON */}
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); setShowMediaDropdown(prev => !prev); }}
                    className="media-button"
                    title="Attach media"
                  >
                    <ImageUpIcon size={25} />
                  </button>

                  {/* MEDIA DROPDOWN - Fixed positioning with proper constraints */}
                  {showMediaDropdown && (
                    <div
                      ref={mediaDropdownRef}
                      className="media-dropdown"
                    >
                      {/* IMAGE INPUT */}
                      <label
                        htmlFor="image"
                        className="cursor-pointer"
                      >
                        <ImageIcon size={18} />
                        <span>Upload Image</span>
                      </label>

                      {/* FILE INPUT */}
                      <label
                        htmlFor="file"
                        className="cursor-pointer"
                      >
                        <FileIcon size={18} />
                        <span>Upload File</span>
                      </label>

                      {/* VIDEO INPUT */}
                      <label
                        htmlFor="video"
                        className="cursor-pointer"
                      >
                        <VideoIcon size={18} />
                        <span>Upload Video</span>
                      </label>
                    </div>
                  )}

                  {/* HIDDEN INPUTS */}
                  <input
                    ref={imageInputRef}
                    type="file"
                    id="image"
                    accept="image/*"
                    className="hidden"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const f = e.target.files && e.target.files[0];
                      if (f instanceof File) setImage(f);
                      e.target.value = "";
                    }}
                  />

                  <input
                    ref={fileInputRef}
                    type="file"
                    id="file"
                    className="hidden"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const f = e.target.files && e.target.files[0];
                      if (f instanceof File) setImage(f);
                      e.target.value = "";
                    }}
                  />

                  <input
                    ref={videoInputRef}
                    type="file"
                    id="video"
                    accept="video/*"
                    className="hidden"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const f = e.target.files && e.target.files[0];
                      if (f instanceof File) setImage(f);
                      e.target.value = "";
                    }}
                  />
                </div>
              </div>
            )}

            {/* Image Composer - for editing before send */}
            {!recording && !audioURL && !sending && image instanceof File ? (
              <ImageComposer
                image={image}
                setImage={setImage}
                caption={text}
                setCaption={setText}
                onSend={() => sendMessage()}
                sending={sending}
              />
            ) : null}

            {/* Send button (shows if text, image, or audio exist) */}
            {(!recording && !audioURL&& (text?.trim() || image || audioURL)) && !(image instanceof File) && (
              <button
                onClick={() => { scrollToBottom(); sendMessage() }}
                className="send-button"
                title="Send message"
                disabled={sending}
              >
                {sending ? (
                  <svg
                    className="animate-spin h-5 w-5 text-white"
                    xmlns="http://www.w3.org/2000/svg"
                    fill="none"
                    viewBox="0 0 24 24"
                  >
                    <circle
                      className="opacity-25"
                      cx="12"
                      cy="12"
                      r="10"
                      stroke="currentColor"
                      strokeWidth="4"
                    ></circle>
                    <path
                      className="opacity-75"
                      fill="currentColor"
                      d="M4 12a8 8 0 018-8v4l3-3-3-3v4a8 8 0 100 16v-4l-3 3 3 3v-4a8 8 0 01-8-8z"
                    ></path>
                  </svg>
                ) : (
                  <SendHorizonal size={20} />
                )}
              </button>
            )}

            {/* Record button (show only if nothing to send) */}
            {!recording && !text?.trim() && !image && !audioURL && (
              <button
                onClick={startRecording}
                className="record-button"
                title="Start voice recording"
              >
                <Mic size={25} />
              </button>
            )}
          </div>
           <VoiceRecorderPreview
  audioURL={audioURL}
  recording={recording}
  stopRecording={stopRecording}
  togglePause={togglePause}
  isPausedRef={isPausedRef}
  recordTime={recordTime}
  setAudioURL={setAudioURL}
  setRecording={setRecording}
  setRecordTime={setRecordTime}
  scrollToBottom={scrollToBottom}
  sendMessage={sendMessage}
/>
        </div>
      </ChatboxInput>:null
     }

    </div>
  );

}; 
export default ChatBox;



