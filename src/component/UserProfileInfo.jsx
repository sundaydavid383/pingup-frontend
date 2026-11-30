// Profile hero: cover, identity, actions, stats and mutual connections.
import {
  BadgeCheck,
  MapPin,
  PenLine,
  CalendarDays,
  Link as LinkIcon,
  MessageSquare,
  Clock,
  UserPlus,
  UserCheck,
  MoreHorizontal,
  Share2,
  Ban,
  ShieldCheck,
  Church,
} from "lucide-react";
import moment from "moment";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import axiosBase from "../utils/axiosBase";
import { useAuth } from "../context/AuthContext";
import ProfileAvatar from "./shared/ProfileAvatar";
import assets from "../assets/assets";
import formatCount from "../utils/formatCount";
import { personAvatar, websiteHref, websiteLabel } from "./profile/ProfileSections";

const BASE = import.meta.env.VITE_SERVER;
const ids = (arr) => (Array.isArray(arr) ? arr.map((x) => String(x?._id ?? x)) : []);

const UserProfileInfo = ({
  user,
  postsCount = 0,
  connections = [],
  setShowEdit,
  isUnauthenticatedVisitor,
  isBlocked,
  blocking,
  onToggleBlock,
  onOpenTab,
  showAlert,
}) => {
  const { user: currentUser, token } = useAuth() || {};
  const navigate = useNavigate();
  const isOwnProfile = currentUser?._id && String(currentUser._id) === String(user?._id);

  const [isFollowing, setIsFollowing] = useState(false);
  const [followersCount, setFollowersCount] = useState(user?.followers?.length || 0);
  const [followBusy, setFollowBusy] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState("none");
  const [canChat, setCanChat] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);

  /* ── relationship state ── */
  useEffect(() => {
    setFollowersCount(user?.followers?.length || 0);
    if (!user || !currentUser) return;
    setIsFollowing(ids(user.followers).includes(String(currentUser._id)));
  }, [user?._id, user?.followers, currentUser?._id]);

  useEffect(() => {
    if (!currentUser?._id || !user?._id || isOwnProfile) return;
    const me = String(currentUser._id);
    if (ids(connections).includes(me)) { setConnectionStatus("connected"); return; }
    // Pending requests aren't in the connection list — ask the API
    axiosBase
      .get(`${BASE}api/user/connections?userId=${user._id}`, { headers: { Authorization: `Bearer ${token}` } })
      .then((res) => {
        const { connections: c = [], pendingConnections = [] } = res.data.data || {};
        if (ids(c).includes(me)) setConnectionStatus("connected");
        else if (pendingConnections.some((pc) => String(pc._id) === me && pc.direction === "incoming")) setConnectionStatus("pending_in");
        else if (pendingConnections.some((pc) => String(pc._id) === me && pc.direction === "outgoing")) setConnectionStatus("pending_out");
        else setConnectionStatus("none");
      })
      .catch(() => setConnectionStatus("none"));
  }, [user?._id, currentUser?._id, connections]);

  useEffect(() => {
    if (!currentUser?._id || !user?._id) return;
    const me = String(currentUser._id);
    setCanChat(
      connectionStatus === "connected" ||
      isFollowing ||
      ids(user.following).includes(me)
    );
  }, [connectionStatus, isFollowing, user, currentUser]);

  useEffect(() => {
    const close = (e) => { if (menuRef.current && !menuRef.current.contains(e.target)) setMenuOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  /* ── actions ── */
  const handleFollow = async () => {
    if (!user || !currentUser || followBusy) return;
    setFollowBusy(true);
    const next = !isFollowing;
    setIsFollowing(next);
    setFollowersCount((n) => Math.max(0, n + (next ? 1 : -1)));
    try {
      const endpoint = next ? "followUser" : "unfollowUser";
      await axiosBase.get(`${BASE}api/user/${endpoint}?userId=${currentUser._id}&id=${user._id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch (err) {
      console.error("Follow/Unfollow Error:", err);
      setIsFollowing(!next);
      setFollowersCount((n) => Math.max(0, n + (next ? -1 : 1)));
      showAlert?.("Couldn't update follow. Try again.", "error");
    } finally {
      setFollowBusy(false);
    }
  };

  const handleConnection = async () => {
    if (!user || !currentUser || connectionStatus !== "none") return;
    setConnectionStatus("loading");
    try {
      await axiosBase.get(`${BASE}api/user/connect?userId=${currentUser._id}&id=${user._id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setConnectionStatus("pending_out");
    } catch (err) {
      console.error("Connection error:", err);
      setConnectionStatus("none");
      showAlert?.("Couldn't send the request. Try again.", "error");
    }
  };

  const handleAcceptConnection = async () => {
    if (!user || !currentUser || connectionStatus !== "pending_in") return;
    setConnectionStatus("loading");
    try {
      await axiosBase.get(`${BASE}api/user/accept?id=${user._id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setConnectionStatus("connected");
      showAlert?.("Connection accepted!", "success");
    } catch (err) {
      console.error("Accept connection error:", err);
      setConnectionStatus("pending_in");
      showAlert?.("Couldn't accept the request. Try again.", "error");
    }
  };

  const handleDeclineConnection = async () => {
    if (!user || !currentUser || connectionStatus !== "pending_in") return;
    setConnectionStatus("loading");
    try {
      await axiosBase.get(`${BASE}api/user/decline?id=${user._id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setConnectionStatus("none");
      showAlert?.("Connection declined.", "success");
    } catch (err) {
      console.error("Decline connection error:", err);
      setConnectionStatus("pending_in");
      showAlert?.("Couldn't decline the request. Try again.", "error");
    }
  };

  const handleShare = async () => {
    setMenuOpen(false);
    const url = `${window.location.origin}/profile/${user._id}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: user.name, url });
      } else {
        await navigator.clipboard.writeText(url);
        showAlert?.("Profile link copied.", "success");
      }
    } catch {
      /* user cancelled share sheet */
    }
  };

  /* ── derived content ── */
  const presence = useMemo(() => {
    if (isOwnProfile || !user) return null;
    const ps = user.privacySettings || {};
    if (ps.showOnlineStatus !== false && user.isOnline) return { online: true, text: "Active now" };
    if (ps.showLastSeen !== false && user.lastActiveAt) {
      return { online: false, text: `Active ${moment(user.lastActiveAt).fromNow()}` };
    }
    return null;
  }, [user, isOwnProfile]);

  const place = [user?.currentCity || user?.location, user?.country]
    .filter(Boolean)
    .filter((v, i, a) => a.indexOf(v) === i)
    .join(", ");

  const mutuals = useMemo(() => {
    if (!currentUser || isOwnProfile) return [];
    const mine = new Set([...ids(currentUser.connections), ...ids(currentUser.following)]);
    return connections.filter((c) => mine.has(String(c._id)));
  }, [connections, currentUser, isOwnProfile]);

  const roleBadge = user?.role === "admin" ? "Admin" : user?.role === "moderator" ? "Moderator" : null;

  if (!user) return null;

  const displayName = assets.capitalizeFullName?.(user.name) || user.name || "Unnamed member";
  const coverUrl = user.coverPhotoUrl || user.cover_photo;
  const viewerCanAct = !isOwnProfile && !isUnauthenticatedVisitor;

  return (
    <section className="pf-card pf-hero">
      {/* Cover */}
      <div className={`pf-cover ${coverUrl ? "has-image" : ""}`}>
        {coverUrl && (
          <img src={coverUrl} alt="" onError={(e) => { e.currentTarget.style.display = "none"; }} />
        )}
      </div>

      <div className="pf-hero-body">
        <div className="pf-hero-top">
          <div className="pf-avatar">
            <ProfileAvatar
              user={user}
              size="100%"
            />
            {presence?.online && <span className="pf-presence-dot" title="Active now" />}
          </div>

          {/* Actions */}
          <div className="pf-actions">
            {isOwnProfile && (
              <>
                <button type="button" className="pf-btn pf-btn--outline" onClick={handleShare}>
                  <Share2 /> <span className="pf-btn-label-optional">Share</span>
                </button>
                <button type="button" className="pf-btn pf-btn--primary" onClick={() => setShowEdit(true)}>
                  <PenLine /> Edit profile
                </button>
              </>
            )}

            {viewerCanAct && !isBlocked && (
              <>
                {canChat && (
                  <button
                    type="button"
                    className="pf-btn pf-btn--outline pf-btn--icon"
                    onClick={() => navigate(`/chatbox/${user._id}`)}
                    aria-label="Message"
                    title="Message"
                  >
                    <MessageSquare />
                  </button>
                )}

                {connectionStatus === "connected" ? (
                  <button type="button" className="pf-btn pf-btn--muted" disabled>
                    <UserCheck /> <span className="pf-btn-label-optional">Connected</span>
                  </button>
                ) : connectionStatus === "pending_in" ? (
                  <>
                    <button
                      type="button"
                      className="pf-btn pf-btn--primary"
                      onClick={handleAcceptConnection}
                    >
                      <UserCheck /> <span className="pf-btn-label-optional">Accept request</span>
                    </button>
                    <button
                      type="button"
                      className="pf-btn pf-btn--outline"
                      onClick={handleDeclineConnection}
                    >
                      <X /> Decline
                    </button>
                  </>
                ) : connectionStatus === "pending_out" ? (
                  <button type="button" className="pf-btn pf-btn--muted" disabled>
                    <Clock /> <span className="pf-btn-label-optional">Request sent</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    className="pf-btn pf-btn--outline"
                    onClick={handleConnection}
                    disabled={connectionStatus === "loading"}
                  >
                    <LinkIcon /> {connectionStatus === "loading" ? "Sending…" : "Connect"}
                  </button>
                )}

                {isFollowing ? (
                  <button
                    type="button"
                    className="pf-btn pf-btn--outline pf-btn--following"
                    onClick={handleFollow}
                    disabled={followBusy}
                  >
                    <span className="pf-swap-rest">Following</span>
                    <span className="pf-swap-hover">Unfollow</span>
                  </button>
                ) : (
                  <button type="button" className="pf-btn pf-btn--primary" onClick={handleFollow} disabled={followBusy}>
                    <UserPlus /> Follow
                  </button>
                )}
              </>
            )}

            {viewerCanAct && (
              <div className="pf-menu-wrap" ref={menuRef}>
                <button
                  type="button"
                  className="pf-btn pf-btn--outline pf-btn--icon"
                  onClick={() => setMenuOpen((o) => !o)}
                  aria-label="More options"
                  aria-expanded={menuOpen}
                >
                  <MoreHorizontal />
                </button>
                {menuOpen && (
                  <div className="pf-menu" role="menu">
                    <button type="button" onClick={handleShare}>
                      <Share2 /> Share profile
                    </button>
                    <button
                      type="button"
                      className={isBlocked ? "" : "is-danger"}
                      disabled={blocking}
                      onClick={() => { setMenuOpen(false); onToggleBlock?.(); }}
                    >
                      {isBlocked ? <ShieldCheck /> : <Ban />}
                      {blocking ? "Please wait…" : isBlocked ? `Unblock ${user.name?.split(" ")[0] || "user"}` : `Block ${user.name?.split(" ")[0] || "user"}`}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Identity */}
        <div className="pf-name-row">
          <h1 className="pf-name">{displayName}</h1>
          {user.isVerified && <BadgeCheck className="pf-verified" aria-label="Verified" />}
          {roleBadge && <span className="pf-badge">{roleBadge}</span>}
        </div>
        <div className="pf-handle">@{user.username || "username"}</div>

        {(user.occupation || user.churchName) && (
          <p className="pf-headline">
            {user.occupation}
            {user.occupation && user.churchName && <span className="pf-sep">·</span>}
            {user.churchName && (
              <>
                {user.churchRole && user.churchRole !== "Other" ? `${user.churchRole} at ` : ""}
                {user.churchName}
              </>
            )}
          </p>
        )}

        {user.bio && <p className="pf-bio">{user.bio}</p>}

        <div className="pf-meta">
          {presence && (
            <span className={`pf-meta-item ${presence.online ? "pf-online-text" : ""}`}>
              {presence.online ? <span className="pf-online-pip" /> : <Clock />}
              {presence.text}
            </span>
          )}
          {place && (
            <span className="pf-meta-item"><MapPin /> {place}</span>
          )}
          {!user.occupation && !user.churchName && user.churchRole && (
            <span className="pf-meta-item"><Church /> {user.churchRole}</span>
          )}
          {user.website && (
            <span className="pf-meta-item">
              <LinkIcon />
              <a href={websiteHref(user.website)} target="_blank" rel="noopener noreferrer">
                {websiteLabel(user.website)}
              </a>
            </span>
          )}
          {user.createdAt && (
            <span className="pf-meta-item"><CalendarDays /> Joined {moment(user.createdAt).format("MMMM YYYY")}</span>
          )}
        </div>

        {/* Stats */}
        <div className="pf-stats">
          <button type="button" className="pf-stat" onClick={() => onOpenTab?.("posts")}>
            <span className="pf-stat-value">{formatCount(postsCount)}</span>
            <span className="pf-stat-label">{postsCount === 1 ? "Post" : "Posts"}</span>
          </button>
          <div className="pf-stat">
            <span className="pf-stat-value">{formatCount(followersCount)}</span>
            <span className="pf-stat-label">{followersCount === 1 ? "Follower" : "Followers"}</span>
          </div>
          <div className="pf-stat">
            <span className="pf-stat-value">{formatCount(user.following?.length || 0)}</span>
            <span className="pf-stat-label">Following</span>
          </div>
          {!isUnauthenticatedVisitor && (
            <button type="button" className="pf-stat" onClick={() => onOpenTab?.("connections")}>
              <span className="pf-stat-value">{formatCount(connections.length)}</span>
              <span className="pf-stat-label">{connections.length === 1 ? "Connection" : "Connections"}</span>
            </button>
          )}
        </div>

        {/* Mutual connections */}
        {mutuals.length > 0 && (
          <div className="pf-mutual">
            <div className="pf-stack">
              {mutuals.slice(0, 3).map((m) => <span key={m._id}>{personAvatar(m, 26)}</span>)}
            </div>
            <span>
              <strong>{mutuals[0].name}</strong>
              {mutuals.length === 2 && <> and <strong>{mutuals[1].name}</strong></>}
              {mutuals.length > 2 && <>, <strong>{mutuals[1].name}</strong> and {mutuals.length - 2} other{mutuals.length - 2 === 1 ? "" : "s"}</>}
              {" "}{mutuals.length === 1 ? "is a mutual connection" : "are mutual connections"}
            </span>
          </div>
        )}

        {isBlocked && viewerCanAct && (
          <div className="pf-blocked">
            <Ban className="w-4 h-4 flex-shrink-0" />
            You've blocked this account. They can't message you or see your activity.
          </div>
        )}
      </div>
    </section>
  );
};

export default UserProfileInfo;
