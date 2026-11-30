import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Users,
  UserPlus,
  UserCheck,
  UserRoundPen,
  MessageSquare,
  Check,
  Loader2,
  Search,
  Compass,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import axiosBase from "../utils/axiosBase";
import "../styles/ui.css";
import "../styles/connections.css";
import { useScrollMemory } from "../utils/pageCache";
import { usePageVisibility } from "../context/PageActivity";
import ProfileAvatar from "../component/shared/ProfileAvatar";
import CustomAlert from "../component/shared/CustomAlert";
import RightSidebar from "../component/RightSidebar";
import MediumSidebarToggle from "../component/shared/MediumSidebarToggle";
import RefreshButton from "../component/shared/RefreshButton";

const Connections = () => {
  const navigate = useNavigate();
  const [currentTab, setCurrentTab] = useState("Followers");
  const [data, setData] = useState({
    followers: [],
    following: [],
    connections: [],
    pendingConnections: [],
  });
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [acceptingId, setAcceptingId] = useState(null);
  const [alertData, setAlertData] = useState(null);
  const [query, setQuery] = useState("");

  const { user, token } = useAuth();

  const showAlert = (message, type = "info") => {
    setAlertData({ message, type });
  };

  const CONN_DATA_KEY = "connections_cached_data";
  const CONN_TIMESTAMP_KEY = "connections_cached_timestamp";
  const CACHE_TTL = 5 * 60 * 1000;

    const fetchConnections = async () => {
    setLoading(true);
    try {
      const userId = user?._id;
      if (!token || !userId) {
        showAlert("Please log in again.", "warning");
        return;
      }
      const res = await axiosBase.get(`api/user/connections?userId=${userId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const d = res?.data?.data || {};
      const formatted = {
        followers: d.followers || [],
        following: d.following || [],
        connections: d.connections || [],
        pendingConnections: d.pendingConnections || [],
      };
      setData(formatted);
      localStorage.setItem("springscircle_connections_full", JSON.stringify(formatted));
    } catch (error) {
      console.error("❌ Error fetching connections:", error);
      showAlert("Failed to load connections. Showing saved data.", "error");
      const cached = localStorage.getItem("springscircle_connections_full");
      setData(
        cached
          ? JSON.parse(cached)
          : { followers: [], following: [], connections: [], pendingConnections: [] }
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const cached = sessionStorage.getItem(CONN_DATA_KEY);
    const cachedTime = sessionStorage.getItem(CONN_TIMESTAMP_KEY);
    const isStale = !cachedTime || Date.now() - parseInt(cachedTime) > CACHE_TTL;

    if (cached && !isStale) {
      try {
        setData(JSON.parse(cached));
        setLoading(false);
      } catch (e) {
        fetchConnections();
      }
    } else {
      fetchConnections();
    }
  }, []);

  // Kept alive in the background: on return, refresh quietly (keeps your tab
  // and scroll) if it's been a couple of minutes.
  const loadedAt = useRef(Date.now());
  usePageVisibility({
    onShow: async () => {
      if (Date.now() - loadedAt.current < 2 * 60 * 1000 || !user?._id) return;
      try {
        const res = await axiosBase.get(`api/user/connections?userId=${user._id}`);
        const d = res?.data?.data || {};
        setData({ followers: d.followers || [], following: d.following || [], connections: d.connections || [], pendingConnections: d.pendingConnections || [] });
        loadedAt.current = Date.now();
      } catch { /* keep what's on screen */ }
    },
  });

  // Come back to the same spot in the list (restored once the list is drawn).
  const { resetScroll } = useScrollMemory("connections", { ready: !loading });

  useEffect(() => {
    if (data.followers.length > 0 || data.following.length > 0) {
      sessionStorage.setItem(CONN_DATA_KEY, JSON.stringify(data));
      sessionStorage.setItem(CONN_TIMESTAMP_KEY, Date.now().toString());
    }
  }, [data]);
  


  const handleRefresh = () => {
    setIsRefreshing(true);
    resetScroll("smooth");
    fetchConnections();
  };

  React.useEffect(() => {
    if (!loading && isRefreshing) {
      setTimeout(() => setIsRefreshing(false), 500);
    }
  }, [loading, isRefreshing]);

  const handleAccept = async (senderId) => {
    if (!user?._id || !token) {
      showAlert("Please log in again.", "warning");
      return;
    }
    try {
      setAcceptingId(senderId);
      const res = await axiosBase.get("api/user/accept", {
        headers: { Authorization: `Bearer ${token}` },
        params: { userId: user._id, id: senderId },
      });
      if (res.data.success) {
        setData((prev) => ({
          ...prev,
          pendingConnections: prev.pendingConnections.filter((u) => u._id !== senderId),
          connections: [
            ...prev.connections,
            prev.pendingConnections.find((u) => u._id === senderId),
          ],
        }));
        showAlert("✅ Connection accepted successfully!", "success");
        fetchConnections();
      } else {
        showAlert(res.data.message || "Failed to accept connection.", "error");
      }
    } catch (error) {
      console.error("❌ Error accepting connection:", error);
      showAlert("Something went wrong. Please try again.", "error");
    } finally {
      setAcceptingId(null);
    }
  };

  const dataArray = [
    { label: "Followers", value: data.followers, icon: Users },
    { label: "Following", value: data.following, icon: UserCheck },
    { label: "Pending", value: data.pendingConnections, icon: UserRoundPen },
    { label: "Connections", value: data.connections, icon: UserPlus },
  ];

  const activeList = dataArray.find((item) => item.label === currentTab)?.value || [];
  const ActiveIcon = dataArray.find((d) => d.label === currentTab)?.icon || Users;
  const incomingCount = (data.pendingConnections || []).filter((u) => u?.direction === "incoming").length;

  const visibleList = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = activeList.filter(Boolean);
    if (!q) return list;
    return list.filter((u) =>
      [u.name, u.username, u.bio].some((f) => (f || "").toLowerCase().includes(q))
    );
  }, [activeList, query]);

  const EMPTY_TEXT = {
    Followers: "When people follow you, they’ll appear here.",
    Following: "People you follow will appear here.",
    Pending: "Connection requests you send or receive will appear here.",
    Connections: "People you connect with will appear here.",
  };

  return (
    <>
      <div className="conn-root">
        <div className="conn-main">
         <div className="conn-wrap">
          <header className="conn-header">
            <div>
              <h1 className="conn-title">Connections</h1>
              <p className="conn-subtitle">Manage the people in your network.</p>
            </div>
            <RefreshButton onRefresh={handleRefresh} isRefreshing={isRefreshing} />
          </header>

          {loading ? (
            <>
              <div className="conn-stats">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="conn-skel" style={{ height: 68 }} />
                ))}
              </div>
              <div className="conn-skel" style={{ height: 320 }} />
            </>
          ) : (
            <>
              {/* Summary tiles — also the tab control */}
              <div className="conn-stats" role="tablist" aria-label="Connection lists">
                {dataArray.map((item) => {
                  const isActive = currentTab === item.label;
                  return (
                    <button
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      key={item.label}
                      onClick={() => { setCurrentTab(item.label); setQuery(""); }}
                      className={`conn-stat${isActive ? " active" : ""}`}
                    >
                      <span className="conn-stat-icon"><item.icon size={18} /></span>
                      <span className="conn-stat-text">
                        <span className="conn-stat-count">{item.value?.length || 0}</span>
                        <span className="conn-stat-label">{item.label}</span>
                      </span>
                      {item.label === "Pending" && incomingCount > 0 && (
                        <span className="conn-stat-dot" title={`${incomingCount} waiting for you`} />
                      )}
                    </button>
                  );
                })}
              </div>

              <section className="conn-panel">
                <div className="conn-panel-head">
                  <h2 className="conn-panel-title">
                    {currentTab}
                    <span className="conn-count-pill">{activeList.length}</span>
                  </h2>
                  {activeList.length > 0 && (
                    <label className="conn-search">
                      <Search size={15} />
                      <input
                        type="search"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder={`Search ${currentTab.toLowerCase()}`}
                        aria-label={`Search ${currentTab.toLowerCase()}`}
                      />
                    </label>
                  )}
                </div>

                {visibleList.length === 0 ? (
                  <div className="conn-empty">
                    <span className="conn-empty-icon">
                      {query ? <Search size={22} /> : <ActiveIcon size={22} />}
                    </span>
                    <p className="conn-empty-title">
                      {query ? "No matches" : `No ${currentTab.toLowerCase()} yet`}
                    </p>
                    <p className="conn-empty-text">
                      {query ? `Nobody in ${currentTab.toLowerCase()} matches “${query}”.` : EMPTY_TEXT[currentTab]}
                    </p>
                    {!query && (
                      <button className="conn-btn conn-btn-primary" onClick={() => navigate("/discover")}>
                        <Compass size={14} /> Find people
                      </button>
                    )}
                  </div>
                ) : (
                  <ul className="conn-list">
                    {visibleList.map((u) => (
                      <li key={u._id} className="conn-row">
                        <button
                          type="button"
                          className="conn-avatar"
                          onClick={() => navigate(`/profile/${u._id}`)}
                          aria-label={`Open ${u.name || u.username || "profile"}`}
                        >
                          <ProfileAvatar
                            user={{
                              _id: u._id,
                              name: u?.name || u?.username || "User",
                              profilePicUrl: u?.profilePicUrl,
                              profilePicBackground: u?.profilePicBackground,
                            }}
                            size={44}
                          />
                        </button>

                        <div className="conn-info" onClick={() => navigate(`/profile/${u._id}`)}>
                          <p className="conn-name">
                            {u.name || u.username}
                            {u.username && u.name && <span className="conn-handle">@{u.username}</span>}
                          </p>
                          <p className="conn-bio">{u.bio || u.occupation || "No bio yet"}</p>
                        </div>

                        <div className="conn-actions">
                          {currentTab === "Pending" && u.direction === "incoming" && (
                            <button
                              className="conn-btn conn-btn-primary"
                              onClick={() => handleAccept(u._id)}
                              disabled={acceptingId === u._id}
                            >
                              {acceptingId === u._id ? (
                                <><Loader2 size={14} className="conn-spin" /> Accepting…</>
                              ) : (
                                <><Check size={14} /> Accept</>
                              )}
                            </button>
                          )}
                          {currentTab === "Pending" && u.direction === "outgoing" && (
                            <span className="conn-btn" aria-disabled="true" style={{ cursor: "default" }}>Requested</span>
                          )}
                          {currentTab === "Connections" && (
                            <button className="conn-btn" onClick={() => navigate(`/chatbox/${u._id}`)}>
                              <MessageSquare size={14} /> Message
                            </button>
                          )}
                          {currentTab !== "Pending" && currentTab !== "Connections" && (
                            <button className="conn-btn" onClick={() => navigate(`/profile/${u._id}`)}>
                              View
                            </button>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </>
          )}
         </div>
        </div>

        <RightSidebar />
        <MediumSidebarToggle />
      </div>

      {alertData && (
        <CustomAlert
          message={alertData.message}
          type={alertData.type}
          onClose={() => setAlertData(null)}
        />
      )}
    </>
  );
};

export default Connections;
