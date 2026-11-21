import React, { useState, useEffect, useRef, useMemo } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { FileText, PenLine, Lock } from "lucide-react";
import axiosBase from "../utils/axiosBase";
import "../styles/ui.css";
import UserProfileInfo from "../component/UserProfileInfo";
import PostCard from "../component/PostCard";
import ProfileModal from "../component/ProfileModal";
import { useAuth } from "../context/AuthContext";
import CustomAlert from "../component/shared/CustomAlert";
import MediaViewer from "../component/shared/MediaViewer";
import ShareModal from "../component/ShareModal";
import CreatePostTrigger from "../component/shared/CreatePostTrigger";
import RightSidebar from "../component/RightSidebar";
import MediumSidebarToggle from "../component/shared/MediumSidebarToggle";
import AuthContainer from "./AuthContainer";
import {
  ProfileStrength,
  ProfileInsights,
  AboutPanel,
  MediaPanel,
  ConnectionsPanel,
  EmptyState,
} from "../component/profile/ProfileSections";
import formatCount from "../utils/formatCount";
import "../styles/profile.css";
import "../styles/postcard.css";
import "../styles/profile-page.css";

const uniqueById = (items = []) => {
  const seen = new Set();
  return Array.isArray(items)
    ? items.filter((item) => {
        const id = item?._id?.toString();
        if (!id || seen.has(id)) return false;
        seen.add(id);
        return true;
      })
    : [];
};

const ProfileHeroSkeleton = () => (
  <div className="pf-card" aria-hidden="true">
    <div className="pf-skel" style={{ height: 196, borderRadius: "14px 14px 0 0" }} />
    <div style={{ padding: "0 24px 24px" }}>
      <div className="pf-skel" style={{ width: 120, height: 120, borderRadius: "50%", marginTop: -56, border: "4px solid #fff" }} />
      <div className="pf-skel" style={{ width: 220, height: 22, marginTop: 16 }} />
      <div className="pf-skel" style={{ width: 120, height: 14, marginTop: 8 }} />
      <div className="pf-skel" style={{ width: "80%", height: 14, marginTop: 18 }} />
      <div className="pf-skel" style={{ width: "60%", height: 14, marginTop: 8 }} />
      <div style={{ display: "flex", gap: 24, marginTop: 22 }}>
        {[0, 1, 2, 3].map((i) => <div key={i} className="pf-skel" style={{ width: 60, height: 34 }} />)}
      </div>
    </div>
  </div>
);

const Profile = () => {
  const { profileId: routeProfileId } = useParams();
  const navigate = useNavigate();
  const { user: currentUser, token } = useAuth() || {};

  // /profile (no id) shows your own profile
  const profileId = routeProfileId || currentUser?._id;
  const isUnauthenticatedVisitor = !currentUser;
  const isCurrentUser = Boolean(currentUser?._id) && String(currentUser._id) === String(profileId);

  const [profileUser, setProfileUser] = useState(null);
  const [posts, setPosts] = useState([]);
  const [connections, setConnections] = useState([]);
  const [connectionsLoading, setConnectionsLoading] = useState(false);
  const [activeTab, setActiveTab] = useState("posts");
  const [showEdit, setShowEdit] = useState(false);
  const [loading, setLoading] = useState(true);
  const [blocking, setBlocking] = useState(false);
  const [isBlocked, setIsBlocked] = useState(() => localStorage.getItem(`blocked_${profileId}`) === "true");
  const [viewer, setViewer] = useState(null);       // { post, index } for MediaViewer
  const [sharePost, setSharePost] = useState(null);

  const [alert, setAlert] = useState({ show: false, message: "", type: "info" });
  const showAlert = (message, type = "info") => setAlert({ show: true, message, type });

  // Top progress bar
  const [progress, setProgress] = useState(0);
  const [showProgress, setShowProgress] = useState(false);
  const progressIntervalRef = useRef(null);
  const mainRef = useRef(null);

  const startProgress = () => {
    clearInterval(progressIntervalRef.current);
    setShowProgress(true);
    setProgress(8);
    progressIntervalRef.current = setInterval(() => {
      setProgress((p) => Math.min(85, p + Math.random() * 8));
    }, 350);
  };

  const finishProgress = () => {
    clearInterval(progressIntervalRef.current);
    setProgress(100);
    setTimeout(() => { setShowProgress(false); setProgress(0); }, 350);
  };

  const fetchProfileData = async () => {
    if (!profileId || profileId === "notifications") {
      setLoading(false);
      return;
    }
    startProgress();
    setLoading(true);
    try {
      const headers = token ? { headers: { Authorization: `Bearer ${token}` } } : {};
      const res = await axiosBase.get(`/api/user/${profileId}?context=profile`, headers);
      const userData = res.data.user || {};

      if (userData.viewerHasBlocked === true) {
        setIsBlocked(true);
        localStorage.setItem(`blocked_${profileId}`, "true");
      } else if (userData.viewerHasBlocked === false) {
        setIsBlocked(false);
        localStorage.removeItem(`blocked_${profileId}`);
      }

      setProfileUser(userData);
      setPosts(uniqueById(Array.isArray(res.data.posts) ? res.data.posts : []));
    } catch (err) {
      console.error("❌ Error fetching profile:", err);
      setPosts([]);
      showAlert(
        err?.response?.status === 404 ? "This profile doesn't exist." : "Failed to load profile data.",
        "error"
      );
    } finally {
      setLoading(false);
      finishProgress();
    }
  };

  const fetchConnections = async () => {
    if (!profileId || !token) return;
    setConnectionsLoading(true);
    try {
      const res = await axiosBase.get(`/api/user/connections?userId=${profileId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const raw = res.data?.data?.connections || [];
      setConnections(
        raw.map((c) => ({
          _id: c._id || c.id,
          name: c.name || "Unknown",
          username: c.username || "",
          occupation: c.occupation || "",
          profilePicUrl: c.profilePicUrl || "",
          profilePicBackground: c.profilePicBackground || "#64748b",
        }))
      );
    } catch (err) {
      console.error("❌ Error fetching connections:", err);
      setConnections([]);
    } finally {
      setConnectionsLoading(false);
    }
  };

  const handleBlockUser = async () => {
    if (!token || !profileId) return;
    const action = isBlocked ? "unblock" : "block";
    if (!window.confirm(`Are you sure you want to ${action} ${profileUser?.name || "this user"}?`)) return;

    setBlocking(true);
    try {
      const res = await axiosBase.post(`/api/user/block/${profileId}`, {}, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const nowBlocked = res.data?.blocked;
      setIsBlocked(nowBlocked);
      if (nowBlocked) {
        localStorage.setItem(`blocked_${profileId}`, "true");
        showAlert(`${profileUser?.name || "User"} has been blocked.`, "success");
      } else {
        localStorage.removeItem(`blocked_${profileId}`);
        showAlert(`${profileUser?.name || "User"} has been unblocked.`, "success");
      }
    } catch (err) {
      console.error("❌ Error blocking/unblocking user:", err);
      showAlert(err?.response?.data?.message || `Failed to ${action} user. Please try again.`, "error");
    } finally {
      setBlocking(false);
    }
  };

  // Switching to a different person: clear the previous profile immediately
  useEffect(() => {
    setProfileUser(null);
    setPosts([]);
    setConnections([]);
    setActiveTab("posts");
    setIsBlocked(localStorage.getItem(`blocked_${profileId}`) === "true");
    mainRef.current?.scrollTo({ top: 0 });
  }, [profileId]);

  useEffect(() => {
    fetchProfileData();
    fetchConnections();
    return () => {
      clearInterval(progressIntervalRef.current);
      setShowEdit(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profileId, currentUser]);

  // Every photo/video across this person's posts, newest first
  const mediaItems = useMemo(
    () =>
      posts.flatMap((post) =>
        (post.attachments || [])
          .map((file, index) => ({ post, file, index }))
          .filter(({ file }) => file?.url && (file.type === "image" || file.type === "video"))
      ),
    [posts]
  );

  const openTab = (tab) => {
    setActiveTab(tab);
    const tabs = document.getElementById("pf-tabs");
    const main = mainRef.current;
    if (tabs && main) {
      const top = main.scrollTop + tabs.getBoundingClientRect().top - main.getBoundingClientRect().top - 8;
      main.scrollTo({ top, behavior: "smooth" });
    }
  };

  const firstName = (profileUser?.name || "").split(" ")[0] || "This member";

  const tabs = [
    { key: "posts", label: "Posts", count: posts.length },
    { key: "media", label: "Media", count: mediaItems.length },
    { key: "about", label: "About" },
    { key: "connections", label: "Connections", count: connections.length },
  ];

  return (
    <>
      {showProgress && (
        <div className="top-progress" style={{ width: `${progress}%`, maxWidth: "var(--profile-main-width)" }} />
      )}

      <div className="w-full min-h-screen no-scrollbar bg-[var(--off-white)] flex justify-center relative overflow-x-hidden">
        <div className={`w-full max-w-[1200px] no-scrollbar flex flex-wrap gap-0 ${isUnauthenticatedVisitor ? "flex-col md:flex-row" : ""}`}>
          <main
            ref={mainRef}
            className={`${isUnauthenticatedVisitor ? "w-full md:w-[60%]" : "profile-main flex-1"} no-scrollbar h-screen profile_max_width overflow-y-scroll py-3 md:py-5 mx-auto box-border overflow-x-hidden profile-main-content`}
          >
            {alert.show && (
              <CustomAlert message={alert.message} type={alert.type} onClose={() => setAlert({ ...alert, show: false })} />
            )}

            <div className="pf">
              {loading && !profileUser ? (
                <ProfileHeroSkeleton />
              ) : !profileUser ? (
                <EmptyState title="Profile unavailable" text="This profile couldn't be loaded. It may have been removed." />
              ) : (
                <>
                  <UserProfileInfo
                    user={profileUser}
                    postsCount={posts.length}
                    connections={connections}
                    setShowEdit={setShowEdit}
                    isUnauthenticatedVisitor={isUnauthenticatedVisitor}
                    isBlocked={isBlocked}
                    blocking={blocking}
                    onToggleBlock={handleBlockUser}
                    onOpenTab={openTab}
                    showAlert={showAlert}
                  />

                  {isCurrentUser && (
                    <>
                      <ProfileStrength user={profileUser} onEdit={() => setShowEdit(true)} />
                      <ProfileInsights viewers={profileUser.profileViewers || []} totalViews={profileUser.profileViews || 0} />
                    </>
                  )}

                  {isUnauthenticatedVisitor ? (
                    // Signed-out visitors get the public "About" only
                    <AboutPanel user={profileUser} isOwnProfile={false} />
                  ) : (
                    <>
                      <nav id="pf-tabs" className="pf-card pf-tabs" role="tablist" aria-label="Profile sections">
                        {tabs.map((t) => (
                          <button
                            key={t.key}
                            type="button"
                            role="tab"
                            aria-selected={activeTab === t.key}
                            className={`pf-tab ${activeTab === t.key ? "is-active" : ""}`}
                            onClick={() => setActiveTab(t.key)}
                          >
                            {t.label}
                            {typeof t.count === "number" && t.count > 0 && (
                              <span className="pf-tab-count">{formatCount(t.count)}</span>
                            )}
                          </button>
                        ))}
                      </nav>

                      {activeTab === "posts" && (
                        <div className="pf-panel pf-post-list">
                          {isCurrentUser && <CreatePostTrigger />}
                          {posts.length ? (
                            posts.map((post) => (
                              <PostCard
                                key={post._id}
                                post={post}
                                setFeeds={setPosts}
                                showAlert={showAlert}
                                onShare={() => setSharePost(post)}
                                onImageClick={(index) => setViewer({ post, index })}
                                onHeaderClick={() => navigate(`/post/${post._id}`)}
                              />
                            ))
                          ) : (
                            profileUser?.isPrivate ? (
                              <EmptyState
                                icon={Lock}
                                title="This profile is private"
                                text={`Only people ${firstName} has chosen can see their posts and details.`}
                              />
                            ) : (
                            <EmptyState
                              icon={FileText}
                              title={isCurrentUser ? "You haven't posted yet" : `${firstName} hasn't posted yet`}
                              text={
                                isCurrentUser
                                  ? "Share a reflection, a testimony or an update with your community."
                                  : "When they share something, it will show up here."
                              }
                              action={
                                isCurrentUser && (
                                  <button type="button" className="pf-btn pf-btn--primary" onClick={() => navigate("/create-post")}>
                                    <PenLine /> Write your first post
                                  </button>
                                )
                              }
                            />
                            )
                          )}
                        </div>
                      )}

                      {activeTab === "media" && (
                        <MediaPanel
                          items={mediaItems}
                          isOwnProfile={isCurrentUser}
                          onOpen={(post, index) => setViewer({ post, index })}
                        />
                      )}

                      {activeTab === "about" && (
                        <AboutPanel
                          user={profileUser}
                          posts={posts}
                          isOwnProfile={isCurrentUser}
                          onEdit={() => setShowEdit(true)}
                        />
                      )}

                      {activeTab === "connections" && (
                        <ConnectionsPanel
                          connections={connections}
                          loading={connectionsLoading}
                          isOwnProfile={isCurrentUser}
                          firstName={firstName}
                        />
                      )}
                    </>
                  )}
                </>
              )}
            </div>
          </main>

          {!isUnauthenticatedVisitor && <RightSidebar />}
          {!isUnauthenticatedVisitor && <MediumSidebarToggle />}
          {!isUnauthenticatedVisitor && showEdit && <ProfileModal setShowEdit={setShowEdit} />}

          {viewer && (
            <MediaViewer post={viewer.post} initialIndex={viewer.index} onClose={() => setViewer(null)} />
          )}

          {sharePost && (
            <ShareModal
              post={sharePost}
              onClose={() => setSharePost(null)}
              onShareSuccess={(newCount) =>
                setPosts((prev) => prev.map((p) => (p._id === sharePost._id ? { ...p, sharesCount: newCount } : p)))
              }
            />
          )}

          {isUnauthenticatedVisitor && (
            <div className="w-full md:w-[40%] auth-side-wrapper">
              <div className="auth-inner">
                <AuthContainer isModal={true} onClose={() => navigate("/")} initialTab="login" />
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
};

export default Profile;
