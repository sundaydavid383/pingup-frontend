import React, { useState, useEffect, useCallback } from "react";
import { Image as ImageIcon, Mic, FileText } from "lucide-react";
import moment from "moment";
import axios from "../utils/axiosBase";
import { useAuth } from "../context/AuthContext";
import { useSocket } from "../context/useSocket";
import { usePipModal } from "../context/PipModalContext";
import ProfileAvatar from "./shared/ProfileAvatar";
import RecentMessagesSkeleton from "./skeleton/RecentMessagesSkeleton";
import { useMessageSeen } from "../../MessageSeenContext";

const RecentMessages = () => {
  const [connections, setConnections] = useState([]);
  const [loading, setLoading] = useState(true);
  const [lastMessages, setLastMessages] = useState({});

  // Use PipModal context - state is managed by context now
  const {
    openPipModal,
    setActiveChatHistory,
    setChatId,
    setChatLoading,
  } = usePipModal();

const { conversations, unreadCountsMap, clearUnreadForChat } = useMessageSeen();
  const { user } = useAuth();
  const { socket, onlineUsers } = useSocket();

  // Fetch chat history when clicking on a user
  const fetchChatHistory = useCallback(async (userId) => {
    if (!user?._id) {
      return;
    }

    setChatLoading(true);

    try {
      const url = `/api/chat/room?user1=${user._id}&user2=${userId}`;
      const res = await axios.get(url);

      if (res.data?.room) {
        setChatId(res.data.room._id);
      }

      const messages = res.data?.messages || [];
      setActiveChatHistory(messages);
    } catch (err) {
      console.error("[RecentMessages] fetchChatHistory error", err);
    } finally {
      setChatLoading(false);
    }
  }, [user?._id, setChatLoading, setChatId, setActiveChatHistory]);

  // Initial Load
  useEffect(() => {
    const fetchData = async () => {
      console.group("📦 [RecentMessages] Initial data fetch");
      console.log("→ Starting initial load...");
      setLoading(true);
      try {
        console.log("🌐 Fetching connections and last messages in parallel...");
        const [connRes, msgRes] = await Promise.all([
          axios.get("api/user/connections"),
          axios.get("api/messages/last")
        ]);
        console.log("✅ Connections response:", { count: connRes.data.data?.connections?.length || connRes.data.data?.followers?.length });
        console.log("✅ Last messages response:", { success: msgRes.data.success, count: Object.keys(msgRes.data.data || {}).length });
        setConnections(connRes.data.data?.connections || connRes.data.data?.followers || []);
        if (msgRes.data.success) setLastMessages(msgRes.data.data);
      } catch (err) {
        console.error("❌ Initial load error:", err);
      }
      finally {
        setLoading(false);
        console.log("✅ Initial load complete");
        console.groupEnd();
      }
    };
    fetchData();
  }, []);

  // Central Socket Listener (Updates both List and PiP)
  useEffect(() => {
    if (!socket) {
      console.warn("⚠️ [RecentMessages] Socket is null — skipping listener setup");
      return;
    }
    console.log("🔌 [RecentMessages] Setting up newMessageNotification listener");

    const handleIncoming = (data) => {
      console.group("📨 [RecentMessages] newMessageNotification received");
      console.log("→ Incoming data:", data);
      const { from_user_id, to_user_id, message } = data;
      const otherId = from_user_id === user._id ? to_user_id : from_user_id;
      console.log("  from:", from_user_id, "to:", to_user_id, "otherId:", otherId);

      // Update the recent list preview
      setLastMessages(prev => ({
        ...prev,
        [otherId]: { ...message, senderId: from_user_id }
      }));
      console.log("  ✓ Updated lastMessages for", otherId);
      console.groupEnd();
    };

    socket.on("newMessageNotification", handleIncoming);
    return () => {
      console.log("🔌 [RecentMessages] Cleaning up newMessageNotification listener");
      socket.off("newMessageNotification", handleIncoming);
    };
  }, [socket, user._id]);

const handleUserClick = useCallback((usr) => {
  // Find convo inline here too, or receive convoId as a param
  const convo = conversations.find(
    (c) => c.otherUser?._id?.toString() === usr._id?.toString()
  );
  const convoId = convo?._id;

  openPipModal(usr._id);
  fetchChatHistory(usr._id);
  if (convoId) clearUnreadForChat(convoId);
}, [conversations, openPipModal, fetchChatHistory, clearUnreadForChat]);

const sortedConnections = React.useMemo(() => {
  if (!connections || connections.length === 0) return [];

  const arr = connections.map((usr) => {
    // Inline the lookup so it always uses the fresh `conversations` snapshot
    const convo = conversations.find(
      (c) => c.otherUser?._id?.toString() === usr._id?.toString()
    );
    const convoId = convo?._id;
    const unread = convoId ? (unreadCountsMap[convoId] || 0) : 0;
    const last = lastMessages[usr._id];
    const priority = unread > 0 ? 0 : 1;
    const timestamp = last?.createdAt
      ? new Date(last.createdAt).getTime()
      : 0;

    return { usr, priority, timestamp, convoId, unread };
  });

  arr.sort((a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    return b.timestamp - a.timestamp;
  });

  return arr; // keep metadata attached for use in render
}, [connections, lastMessages, conversations, unreadCountsMap]);
const previewOf = (last) => {
    if (!last) return <span style={{ fontStyle: "italic" }}>Say hello</span>;
    if (last.type === "image") return <><ImageIcon size={13} /><span>Photo</span></>;
    if (last.type === "audio") return <><Mic size={13} /><span>Voice message</span></>;
    if (last.type === "file") return <><FileText size={13} /><span>Document</span></>;
    return <span>{last.text}</span>;
  };
  const timeOf = (d) => {
    if (!d) return "";
    const m = moment(d);
    return m.isSame(moment(), "day") ? m.format("h:mm A") : m.isSame(moment(), "year") ? m.format("MMM D") : m.format("MMM D, YYYY");
  };

  return (
    <section className="rs-card" aria-label="Recent messages">
      <div className="rs-card-head">
        <h2 className="rs-card-title">Recent messages</h2>
      </div>

      {loading ? (
        <div className="rm2-list"><RecentMessagesSkeleton /></div>
      ) : connections.length === 0 ? (
        <p className="rm2-empty">No conversations yet. Connect with someone to start chatting.</p>
      ) : (
        <div className="rm2-list">
          {sortedConnections.slice(0, 8).map(({ usr, unread }) => {
            const last = lastMessages[usr._id];
            return (
              <div
                key={usr._id}
                className={`rm2-row ${unread > 0 ? "is-unread" : ""}`}
                role="button"
                tabIndex={0}
                onClick={() => handleUserClick(usr)}
                onKeyDown={(e) => e.key === "Enter" && handleUserClick(usr)}
              >
                <div className="rm2-avatar">
                  <ProfileAvatar user={usr} size={40} />
                  {onlineUsers.has(usr._id?.toString()) && <span className="pro-online" />}
                </div>
                <div className="rm2-text">
                  <div className="rm2-top">
                    <span className="rm2-name">{usr.name || `@${usr.username}`}</span>
                    {last && <span className="rm2-time">{timeOf(last.createdAt)}</span>}
                  </div>
                  <div className="rm2-bottom">
                    <span className="rm2-preview">{previewOf(last)}</span>
                    {unread > 0 && <span className="pro-badge">{unread > 99 ? "99+" : unread}</span>}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};

export default RecentMessages;
