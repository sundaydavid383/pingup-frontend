import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import { MapPin, UserPlus, MessageSquare, Check, Clock, Plus, X, Sparkles, Briefcase, Users, Loader2 } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import CustomAlert from "./shared/CustomAlert";
import ProfileAvatar from "../component/shared/ProfileAvatar";

const BASE = (import.meta.env.VITE_SERVER || "").replace(/\/$/, "");


const Spinner = () => <Loader2 size={15} className="animate-spin" />;

export default function UserCard({ user: rawUser, onUserUpdate, onDismiss }) {
  const { user: ctxUser, token: ctxToken } = useAuth();
  const navigate = useNavigate();

  const storedUser = (() => {
    try { return JSON.parse(localStorage.getItem("springsCircleUser")) || {}; }
    catch { return {}; }
  })();

  const activeUser  = ctxUser?._id ? ctxUser : storedUser;
  const activeToken = ctxToken || localStorage.getItem("token") || null;
  const authHeaders = () => activeToken ? { Authorization: `Bearer ${activeToken}` } : {};

  // ── Normalise incoming prop ────────────────────────────────────────────────
  const user = {
    _id:              rawUser._id || String(rawUser.id || ""),
    name:             rawUser.name || rawUser.full_name || rawUser.displayName || "",
    username:         rawUser.username || rawUser.handle || "",
    profilePicUrl:    rawUser.profilePicUrl || rawUser.profile_image || rawUser.profileImage || "",
    profilePicBackground: rawUser.profilePicBackground,
    bio:              rawUser.bio || rawUser.description || "",
    location:         rawUser.currentCity || rawUser.location || rawUser.city || "",
    occupation:       rawUser.occupation || "",
    followersCount:   Array.isArray(rawUser.followers)
                        ? rawUser.followers.length
                        : (rawUser.followersCount ?? 0),
    reason:           rawUser.reason || "",
    isFollowing:      rawUser.isFollowing      ?? false,
    connectionStatus: rawUser.connectionStatus ?? "none",
  };

  // ── Local state — initialised from prop, then owned locally ───────────────
  const [followersCount,    setFollowersCount]    = useState(user.followersCount);
  const [isFollowing,       setIsFollowing]       = useState(user.isFollowing);
  const [connectionStatus,  setConnectionStatus]  = useState(user.connectionStatus);
  const [disabledFollow,    setDisabledFollow]    = useState(false);
  const [isConnecting,      setIsConnecting]      = useState(false);
  const [isProcessing,      setIsProcessing]      = useState(false);
  const [alert,             setAlert]             = useState({ open: false, message: "", type: "info" });
  const isSelf = activeUser?._id && String(activeUser._id) === String(user._id);
  // ── KEY FIX: sync state when the parent re-renders with fresh props ────────
  // This is what makes the cache-bust + refresh actually update the buttons.
  useEffect(() => {
    setIsFollowing(rawUser.isFollowing ?? false);
    setConnectionStatus(rawUser.connectionStatus ?? "none");
    setFollowersCount(
      Array.isArray(rawUser.followers)
        ? rawUser.followers.length
        : (rawUser.followersCount ?? 0)
    );
  }, [rawUser.isFollowing, rawUser.connectionStatus, rawUser.followersCount, rawUser.followers]);

  const showAlert = (message, type = "info") =>
    setAlert({ open: true, message, type });

  // ── Notify parent of any state change ─────────────────────────────────────
  // Keeps the Discover page list and its sessionStorage cache in sync.
  const notifyParent = (patch) => {
    if (typeof onUserUpdate === "function") {
      onUserUpdate({ ...rawUser, ...patch });
    }
  };

  // ── Follow / Unfollow ─────────────────────────────────────────────────────
  const handleFollow = async () => {
    if (!activeUser?._id) { showAlert("Please login to follow users.", "error"); return; }

    const wasFollowing = isFollowing;
    const action = wasFollowing ? "unfollowUser" : "followUser";

    // Optimistic update
    setIsFollowing(!wasFollowing);
    setFollowersCount((c) => wasFollowing ? Math.max(0, c - 1) : c + 1);
    setDisabledFollow(true);

    try {
      const res = await axios.get(
        `${BASE}/api/user/${action}?userId=${activeUser._id}&id=${user._id}`,
        { headers: authHeaders() }
      );

      if (res.data.success) {
        const newFollowing = !wasFollowing;
        notifyParent({ isFollowing: newFollowing });
        showAlert(res.data.message || (newFollowing ? "Followed" : "Unfollowed"), "success");
      } else {
        // Revert on failure
        setIsFollowing(wasFollowing);
        setFollowersCount((c) => wasFollowing ? c + 1 : Math.max(0, c - 1));
        showAlert(res.data.message || "Could not update follow.", "error");
      }
    } catch {
      setIsFollowing(wasFollowing);
      setFollowersCount((c) => wasFollowing ? c + 1 : Math.max(0, c - 1));
      showAlert("Could not update follow. Try again.", "error");
    } finally {
      setDisabledFollow(false);
    }
  };

  // ── Send connection request ───────────────────────────────────────────────
  const handleConnectionRequest = async () => {
    if (!activeUser?._id) { showAlert("Please login to send connection requests.", "error"); return; }
    setIsConnecting(true);

    try {
      const res = await axios.get(
        `${BASE}/api/user/connect?userId=${activeUser._id}&id=${user._id}`,
        { headers: authHeaders() }
      );

      if (res.data.success) {
        // Optimistically move to pending_out — server confirmed the request was created
        setConnectionStatus("pending_out");
        notifyParent({ connectionStatus: "pending_out" });
        showAlert(res.data.message || "Request sent.", "success");
      } else {
        showAlert(res.data.message || "Could not send request.", "error");
      }
    } catch {
      showAlert("Could not send request. Try again.", "error");
    } finally {
      setIsConnecting(false);
    }
  };

  // ── Accept incoming connection ────────────────────────────────────────────
  const handleAccept = async () => {
    if (!activeUser?._id) return;
    setIsProcessing(true);

    try {
      const res = await axios.get(
        `${BASE}/api/user/accept?userId=${activeUser._id}&id=${user._id}`,
        { headers: authHeaders() }
      );

      if (res.data.success) {
        // Accepted → show Message button
        setConnectionStatus("connected");
        notifyParent({ connectionStatus: "connected" });
        showAlert(res.data.message || "Connection accepted!", "success");
      } else {
        showAlert(res.data.message || "Failed to accept connection.", "error");
      }
    } catch {
      showAlert("Error accepting connection. Try again.", "error");
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <>
      {alert.open && (
        <CustomAlert
          message={alert.message}
          type={alert.type}
          onClose={() => setAlert({ open: false, message: "", type: "info" })}
        />
      )}

      <article className="pc2">
        {typeof onDismiss === "function" && !isSelf && (
          <button
            type="button"
            className="pc2-dismiss"
            aria-label={`Don't suggest ${user.name || user.username}`}
            title="Don't suggest this person"
            onClick={() => onDismiss(user._id)}
          >
            <X size={15} />
          </button>
        )}

        <div className="pc2-top" role="link" tabIndex={0}
          onClick={() => navigate(`/profile/${user._id}`)}
          onKeyDown={(e) => e.key === "Enter" && navigate(`/profile/${user._id}`)}>
          <div className="pc2-avatar">
            <ProfileAvatar
              user={{ _id: user._id, name: user.name || user.username, profilePicUrl: user.profilePicUrl, profilePicBackground: user.profilePicBackground }}
              size={56}
              ring={false}
            />
          </div>
          <div className="pc2-id">
            <div className="pc2-name">{user.name || user.username}</div>
            {user.username && <div className="pc2-handle">@{user.username}</div>}
          </div>
        </div>

        {user.reason && (
          <div className="pc2-reason" title={user.reason}>
            <Sparkles size={12} />{user.reason}
          </div>
        )}

        {user.bio && <p className="pc2-bio">{user.bio}</p>}

        {(user.occupation || user.location) && (
          <div className="pc2-meta">
            {user.occupation && (
              <span className="pc2-chip" title={user.occupation}>
                <Briefcase size={12} />{user.occupation}
              </span>
            )}
            {user.location && (
              <span className="pc2-chip" title={user.location}>
                <MapPin size={12} />{user.location}
              </span>
            )}
          </div>
        )}

        <div className="pc2-foot">
          <span className="pc2-stat">
            <Users size={13} />
            <b>{Number(followersCount || 0).toLocaleString()}</b>
            {followersCount === 1 ? "follower" : "followers"}
          </span>
          {connectionStatus === "connected" && (
            <span className="pc2-tag"><Check size={11} /> Connected</span>
          )}
        </div>

        {!isSelf && (
          <div className="pc2-actions">
            {connectionStatus === "connected" && (
              <button type="button" className="pro-btn pro-btn-primary" onClick={() => navigate(`/chatbox/${user._id}`)}>
                <MessageSquare size={15} /> Message
              </button>
            )}
            {connectionStatus === "pending_in" && (
              <button type="button" className="pro-btn pro-btn-primary" onClick={handleAccept} disabled={isProcessing}>
                {isProcessing ? <Spinner /> : <Check size={15} />} {isProcessing ? "Accepting…" : "Accept request"}
              </button>
            )}
            {connectionStatus === "pending_out" && (
              <button type="button" className="pro-btn pro-btn-secondary" disabled>
                <Clock size={15} /> Request sent
              </button>
            )}
            {connectionStatus === "none" && (
              <button type="button" className="pro-btn pro-btn-primary" onClick={handleConnectionRequest} disabled={isConnecting}>
                {isConnecting ? <Spinner /> : <UserPlus size={15} />} Connect
              </button>
            )}
            <button
              type="button"
              className="pro-btn pro-btn-secondary"
              onClick={handleFollow}
              disabled={disabledFollow}
              aria-pressed={isFollowing}
            >
              {disabledFollow ? <Spinner /> : isFollowing ? <Check size={15} /> : <Plus size={15} />}
              {isFollowing ? "Following" : "Follow"}
            </button>
          </div>
        )}
      </article>
    </>
  );
}
