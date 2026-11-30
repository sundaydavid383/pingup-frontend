import React, { useState, useEffect, useMemo } from "react";
import ChatBox from "../pages/ChatBox.jsx";
import { useNavigate, useSearchParams } from "react-router-dom";
import moment from "moment";
import { MessageSquare, ImageIcon, Mic, Search, X, Compass, Phone, Video, CheckCheck, WifiOff, Users, Plus, Link2, FileText } from "lucide-react";
import ProfileAvatar from "../component/shared/ProfileAvatar";
import { useAuth } from "../context/AuthContext";
import { useSocket } from "../context/SocketContext";
import useCall from "../hooks/useCall";
import { useMessageSeen } from "../../MessageSeenContext";
import { useGroups } from "../context/GroupsContext";
import Tooltip from "../component/shared/Tooltip";
import GroupChat from "../component/groups/GroupChat";
import GroupAvatar from "../component/groups/GroupAvatar";
import CreateGroupModal from "../component/groups/CreateGroupModal";
import axiosBase from "../utils/axiosBase";
import "../styles/groups.css";

const Messages = () => {
  const [activeChatId, setActiveChatId] = useState(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") === "groups" ? "groups" : "chats";
  const [activeGroupId, setActiveGroupId] = useState(() => params.get("group"));
  const [creating, setCreating] = useState(false);
  const [callHistory, setCallHistory] = useState([]);
  const { groups, loading: groupsLoading, failed: groupsFailed, totalUnread: groupUnread } = useGroups();
  const setTab = (t) => {
    const next = new URLSearchParams(params);
    if (t === "groups") next.set("tab", "groups"); else next.delete("tab");
    setParams(next, { replace: true });
    setSearchTerm("");
  };
  const openGroup = (id) => {
    setActiveGroupId(id);
    setActiveChatId(null);
    if (window.innerWidth < 768) navigate(`/groups/${id}`);
  };
  const filteredGroups = useMemo(() => {
    const t = searchTerm.trim().toLowerCase();
    return t ? groups.filter((g) => g.name.toLowerCase().includes(t)) : groups;
  }, [groups, searchTerm]);
  const { user } = useAuth();
  const { socket, onlineUsers, isOnline } = useSocket();
  const { initiateAudioCall, initiateVideoCall } = useCall();
  const navigate = useNavigate();

  useEffect(() => {
    if (!user?._id) return undefined;
    let active = true;
    const refresh = () => axiosBase.get("/api/calls/history", { params: { limit: 100 } })
      .then(({ data }) => {
        if (active) setCallHistory(Array.isArray(data?.calls) ? data.calls : []);
      })
      .catch((error) => {
        if (active) console.error("Unable to load recent call history:", error);
      });
    const refreshAfterCall = () => {
      window.setTimeout(() => {
        if (active) refresh();
      }, 700);
    };

    refresh();
    const callEvents = ["callCancelled", "callRejectedAck", "callEndedAck"];
    callEvents.forEach((event) => socket?.on(event, refreshAfterCall));
    return () => {
      active = false;
      callEvents.forEach((event) => socket?.off(event, refreshAfterCall));
    };
  }, [socket, user?._id]);

  const missedCallsByUser = useMemo(() => {
    const calls = new Map();
    callHistory.forEach((call) => {
      const receiverId = call.receiver?._id || call.receiver;
      const caller = call.initiator;
      const callerId = caller?._id || caller;
      if (
        call.status === "missed" &&
        String(receiverId) === String(user?._id) &&
        callerId &&
        !calls.has(String(callerId))
      ) {
        calls.set(String(callerId), call);
      }
    });
    return calls;
  }, [callHistory, user?._id]);

  const {
    conversations,
    unreadCountsMap,
    totalUnreadCount,
    failedToFetch,
    loading,
    setLoading,
    setActiveChatId: setContextActiveChatId,
    clearUnreadForChat,
    getConvoByChatId,
  } = useMessageSeen();


  const sortedConversations = useMemo(() => {
    if (!conversations || conversations.length === 0) return [];

    const getConversationData = (convo) => {
      const unreadCount = unreadCountsMap[convo._id] || 0;
      const isActive = activeChatId === convo.otherUser?._id;
      let priorityLevel;
      if (isActive) priorityLevel = 0;
      else if (unreadCount > 0) priorityLevel = 1;
      else priorityLevel = 2;
      const timestamp = convo.lastMessage?.createdAt
        ? new Date(convo.lastMessage.createdAt).getTime()
        : 0;
      return { priorityLevel, timestamp, unreadCount };
    };

    const conversationsWithData = conversations.map((convo) => ({
      convo,
      ...getConversationData(convo),
    }));

    conversationsWithData.sort((a, b) => {
      if (a.priorityLevel !== b.priorityLevel)
        return a.priorityLevel - b.priorityLevel;
      return b.timestamp - a.timestamp;
    });

    return conversationsWithData.map((item) => item.convo);
  }, [conversations, unreadCountsMap, activeChatId]);

  const filteredConnections = useMemo(
    () =>
      sortedConversations.filter((convo) => {
        if (!searchTerm) return true;
        const term = searchTerm.toLowerCase();
        const otherUser = convo.otherUser;
        if (!otherUser) return false;
        return (
          otherUser.name?.toLowerCase().includes(term) ||
          otherUser.username?.toLowerCase().includes(term)
        );
      }),
    [sortedConversations, searchTerm]
  );

const handleOpenChat = (userId) => {
    setActiveChatId(userId);
    setActiveGroupId(null);
    // ✅ FIX-6: Clear unread badge immediately on click — don't wait for ChatBox to mount
    const convo = conversations.find(
      (c) => c.otherUser?._id?.toString() === userId?.toString()
    );
    if (convo?._id) {
      clearUnreadForChat(convo._id);
    }
    if (window.innerWidth < 768) navigate(`/chatbox/${userId}`);
  };

  const highlightMatch = (text, term) => {
    if (!term || !text) return text;
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const parts = text.split(new RegExp(`(${escaped})`, "gi"));
    return parts.map((part, i) =>
      part.toLowerCase() === term.toLowerCase() ? <mark key={i} className="mx-highlight">{part}</mark> : part
    );
  };

  const timeOf = (d) => {
    if (!d) return "";
    const m = moment(d);
    if (m.isSame(moment(), "day")) return m.format("h:mm A");
    if (m.isSame(moment().subtract(1, "day"), "day")) return "Yesterday";
    if (m.isAfter(moment().subtract(6, "days"))) return m.format("ddd");
    return m.isSame(moment(), "year") ? m.format("MMM D") : m.format("MMM D, YYYY");
  };

  const previewOf = (last) => {
    const type = last.message_type || last.type;
    if (type === "image") return <><ImageIcon size={13} /><span>Photo</span></>;
    if (type === "audio") return <><Mic size={13} /><span>Voice message</span></>;
    if (type === "video") return <><Video size={13} /><span>Video</span></>;
    if (type === "file") return <><FileText size={13} /><span>Document</span></>;
    if (type === "meeting") return <><Video size={13} /><span>Meeting invite</span></>;
    return <span>{last.text}</span>;
  };

  return (
    <div className="mx">
      {/* ── Conversation list ── */}
      <section className="mx-list-col" aria-label="Conversations">
        <header className="mx-head">
          <h1 className="mx-title">Messages</h1>
          <button type="button" className="pro-btn pro-btn-secondary pro-btn-sm" style={{ marginLeft: "auto" }} onClick={() => setCreating(true)} aria-label="Create a new group">
            <Users size={14} /> New group
          </button>
        </header>

        <div className="mx-tabs" role="tablist" aria-label="Conversation type">
          <button type="button" role="tab" aria-selected={tab === "chats"} className={`mx-tab${tab === "chats" ? " is-on" : ""}`} onClick={() => setTab("chats")}>
            Chats {totalUnreadCount > 0 && <span className="pro-badge">{totalUnreadCount > 99 ? "99+" : totalUnreadCount}</span>}
          </button>
          <button type="button" role="tab" aria-selected={tab === "groups"} className={`mx-tab${tab === "groups" ? " is-on" : ""}`} onClick={() => setTab("groups")}>
            Groups {groupUnread > 0 && <span className="pro-badge">{groupUnread > 99 ? "99+" : groupUnread}</span>}
          </button>
        </div>

        <div className="mx-search">
          <Search size={16} className="mx-search-icon" />
          <input
            type="text"
            placeholder={tab === "groups" ? "Search groups" : "Search by name or username"}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") e.target.blur(); }}
            aria-label="Search conversations"
          />
          {searchTerm && (
            <button type="button" className="mx-search-clear" onClick={() => setSearchTerm("")} aria-label="Clear search">
              <X size={14} />
            </button>
          )}
        </div>

        {tab === "groups" && (
          <div className="mx-list">
            <button type="button" className="mx-new-group" onClick={() => setCreating(true)}>
              <span className="mx-new-group-icon"><Plus size={20} /></span>
              Create a group
            </button>
            {groupsLoading && Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="mx-skel">
                <div className="mx-skel-avatar" />
                <div className="mx-skel-lines">
                  <div className="mx-skel-line" style={{ width: "45%" }} />
                  <div className="mx-skel-line" style={{ width: "70%" }} />
                </div>
              </div>
            ))}
            {!groupsLoading && filteredGroups.map((g) => {
              const last = g.lastMessage;
              const active = activeGroupId === g._id;
              return (
                <div
                  key={g._id}
                  className={`mx-row ${active ? "is-active" : ""} ${g.unread > 0 ? "is-unread" : ""}`}
                  role="button"
                  tabIndex={0}
                  onClick={() => openGroup(g._id)}
                  onKeyDown={(e) => e.key === "Enter" && openGroup(g._id)}
                >
                  <div className="mx-avatar"><GroupAvatar group={g} size={44} /></div>
                  <div className="mx-text">
                    <div className="mx-top">
                      <span className="mx-name">{highlightMatch(g.name, searchTerm)}</span>
                      {last?.createdAt && <span className="mx-time">{timeOf(last.createdAt)}</span>}
                    </div>
                    <div className="mx-bottom">
                      <span className="mx-preview">
                        {g.meeting ? (
                          <span className="mx-call-chip"><Video size={13} /> Call in progress · {g.meeting.count}</span>
                        ) : last ? (
                          <>
                            {last.senderName && last.type !== "system" && last.type !== "call" && (
                              <span className="mx-you">{String(last.sender) === String(user._id) ? "You:" : `${last.senderName.split(" ")[0]}:`}</span>
                            )}
                            <span>{last.text}</span>
                          </>
                        ) : (
                          <span>{g.memberCount} members</span>
                        )}
                      </span>
                      {g.unread > 0 && !g.muted && <span className="pro-badge">{g.unread > 99 ? "99+" : g.unread}</span>}
                    </div>
                  </div>
                </div>
              );
            })}
            {!groupsLoading && filteredGroups.length === 0 && (
              <div className="mx-empty">
                {groupsFailed ? (
                  <>
                    <div className="mx-empty-icon"><WifiOff size={20} /></div>
                    <p className="mx-empty-title">Can’t load your groups</p>
                    <p className="mx-empty-text">Check your internet connection and try again.</p>
                  </>
                ) : searchTerm ? (
                  <>
                    <div className="mx-empty-icon"><Search size={20} /></div>
                    <p className="mx-empty-title">No results</p>
                    <p className="mx-empty-text">No groups match “{searchTerm}”.</p>
                  </>
                ) : (
                  <>
                    <div className="mx-empty-icon"><Users size={20} /></div>
                    <p className="mx-empty-title">No groups yet</p>
                    <p className="mx-empty-text">Create a group for your fellowship, team or family, then invite anyone with a link.</p>
                  </>
                )}
              </div>
            )}
          </div>
        )}

        {tab === "chats" && !loading && filteredConnections.length > 0 && (
          <div className="mx-label">
            {searchTerm ? `${filteredConnections.length} result${filteredConnections.length !== 1 ? "s" : ""}` : "Recent"}
          </div>
        )}

        {tab === "chats" && <div className="mx-list">
          {loading && Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="mx-skel">
              <div className="mx-skel-avatar" />
              <div className="mx-skel-lines">
                <div className="mx-skel-line" style={{ width: "50%" }} />
                <div className="mx-skel-line" style={{ width: "75%" }} />
              </div>
            </div>
          ))}

          {!loading && filteredConnections.map((convo) => {
            const other = convo.otherUser;
            if (!other) return null;
            const last = convo.lastMessage;
            const missedCall = missedCallsByUser.get(String(other._id));
            const unread = unreadCountsMap[convo._id] || 0;
            const active = activeChatId === other._id;
            return (
              <div
                key={other._id}
                className={`mx-row ${active ? "is-active" : ""} ${unread > 0 ? "is-unread" : ""}`}
                role="button"
                tabIndex={0}
                onClick={() => handleOpenChat(other._id)}
                onKeyDown={(e) => e.key === "Enter" && handleOpenChat(other._id)}
              >
                <div className="mx-avatar">
                  <ProfileAvatar
                    user={{
                      _id: other._id,
                      name: other.name || "User",
                      profilePicUrl: other.profile_picture || other.profilePicUrl,
                      profilePicBackground: other.profilePicBackground,
                    }}
                    size={44}
                  />
                  {onlineUsers.has(other._id?.toString()) && <span className="pro-online" />}
                </div>
                <div className="mx-text">
                  <div className="mx-top">
                    <span className="mx-name">
                      {highlightMatch(other.name || other.username, searchTerm)}
                      {other.name && searchTerm && <span className="mx-handle">@{highlightMatch(other.username, searchTerm)}</span>}
                    </span>
                    {last && <span className="mx-time">{timeOf(last.createdAt)}</span>}
                  </div>
                  <div className="mx-bottom">
                    <span className="mx-preview">
                      {missedCall ? (
                        <span className="mx-call-missed">
                          {missedCall.type === "video" ? <Video size={13} /> : <Phone size={13} />}
                          Missed {missedCall.type === "video" ? "video" : "voice"} call
                        </span>
                      ) : last ? (
                        <>
                          {String(last.from_user_id) === String(user._id) && <span className="mx-you">You:</span>}
                          {previewOf(last)}
                        </>
                      ) : (
                        <span>No messages yet</span>
                      )}
                    </span>
                    {missedCall && (
                      <Tooltip content={isOnline ? "Call back" : "No internet connection"} disabled={!isOnline}>
                        <button
                          type="button"
                          className="mx-callback"
                          disabled={!isOnline}
                          onKeyDown={(event) => {
                            if (event.key === "Enter" || event.key === " ") event.stopPropagation();
                          }}
                          onClick={(event) => {
                            event.stopPropagation();
                            if (!isOnline) return;
                            const caller = missedCall.initiator;
                            const name = caller?.name || other.name || other.username || "Contact";
                            const image = caller?.profilePicUrl || caller?.profile_picture || other.profile_picture || null;
                            if (missedCall.type === "video") {
                              initiateVideoCall(other._id, name, image);
                            } else {
                              initiateAudioCall(other._id, name, image);
                            }
                          }}
                          aria-label={`Call back ${other.name || other.username}`}
                        >
                          <Phone size={13} />
                          <span>Call back</span>
                        </button>
                      </Tooltip>
                    )}
                    {unread > 0 && <span className="pro-badge">{unread > 99 ? "99+" : unread}</span>}
                  </div>
                </div>
              </div>
            );
          })}

          {!loading && filteredConnections.length === 0 && (
            <div className="mx-empty">
              {failedToFetch ? (
                <>
                  <div className="mx-empty-icon"><WifiOff size={20} /></div>
                  <p className="mx-empty-title">Can't load your messages</p>
                  <p className="mx-empty-text">Check your internet connection and try again.</p>
                </>
              ) : searchTerm ? (
                <>
                  <div className="mx-empty-icon"><Search size={20} /></div>
                  <p className="mx-empty-title">No results</p>
                  <p className="mx-empty-text">No conversations match “{searchTerm}”.</p>
                </>
              ) : (
                <>
                  <div className="mx-empty-icon"><MessageSquare size={20} /></div>
                  <p className="mx-empty-title">No conversations yet</p>
                  <p className="mx-empty-text">Connect with people to start messaging them.</p>
                  <button type="button" className="pro-btn pro-btn-primary" onClick={() => navigate("/discover")}>
                    <Compass size={15} /> Find people
                  </button>
                </>
              )}
            </div>
          )}
        </div>}
      </section>

      {/* ── Open conversation ── */}
      <section className="mx-chat-col" aria-label="Conversation">
        {activeGroupId ? (
          <div style={{ width: "100%", height: "100%", minWidth: 0, display: "flex" }}>
            <GroupChat groupId={activeGroupId} />
          </div>
        ) : activeChatId ? (
          <div style={{ width: "100%", height: "100%", minWidth: 0 }}>
            <ChatBox userId={activeChatId} />
          </div>
        ) : (
          <div className="mx-placeholder">
            <div className="mx-placeholder-icon"><MessageSquare size={28} /></div>
            <h2>Your messages</h2>
            <p>Choose a conversation on the left to read and reply. New messages appear here instantly.</p>
            <button type="button" className="pro-btn pro-btn-secondary" onClick={() => navigate("/discover")}>
              <Compass size={15} /> Find people to message
            </button>
            <div className="mx-features" aria-label="What you can do in a chat">
              <span><Mic size={14} /> Voice notes</span>
              <span><Phone size={14} /> Voice calls</span>
              <span><Video size={14} /> Video calls</span>
              <span><CheckCheck size={14} /> Read receipts</span>
              <span><Users size={14} /> Group chats</span>
              <span><Link2 size={14} /> Invite links</span>
            </div>
          </div>
        )}
      </section>

      {creating && (
        <CreateGroupModal
          onClose={() => setCreating(false)}
          onCreated={(g) => {
            setCreating(false);
            setTab("groups");
            if (g?._id) openGroup(g._id);
          }}
        />
      )}
    </div>
  );
};

export default Messages;