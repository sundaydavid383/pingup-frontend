// src/pages/SinglePostPage.jsx — one post on its own page (shared links, notifications)
import { useParams, useNavigate } from "react-router-dom";
import { useState, useEffect, useCallback } from "react";
import { ArrowLeft, FileX2, RotateCw } from "lucide-react";
import axiosBase from "../utils/axiosBase";
import PostCard from "../component/PostCard";
import PostViewer from "../component/PostViewer";
import ShareModal from "../component/ShareModal";
import PostCardSkeleton from "../component/shared/PostCardSkeleton";
import CustomAlert from "../component/shared/CustomAlert";
import RightSidebar from "../component/RightSidebar";
import MediumSidebarToggle from "../component/shared/MediumSidebarToggle";
import "../styles/postcard.css";
import "../styles/single-post.css";

const SinglePostPage = () => {
  const { postId } = useParams();
  const navigate = useNavigate();
  const [post, setPost] = useState(null);
  const [status, setStatus] = useState("loading"); // loading | ready | missing | error
  const [viewerOpen, setViewerOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [alertData, setAlertData] = useState(null);

  const load = useCallback(async () => {
    setStatus("loading");
    try {
      const res = await axiosBase.get(`api/posts/${postId}`);
      if (res.data?.post) {
        setPost(res.data.post);
        setStatus("ready");
      } else {
        setStatus("missing");
      }
    } catch (err) {
      setStatus(err?.response?.status === 404 ? "missing" : "error");
    }
  }, [postId]);

  useEffect(() => { load(); }, [load]);

  // PostCard updates the list it came from; here that list is just this post.
  // If it removes the post (deleted / not interested), leave the page.
  const setFeeds = useCallback((updater) => {
    const prev = post;
    const next = typeof updater === "function" ? updater(prev ? [prev] : []) : updater;
    const updated = Array.isArray(next) ? next.find((p) => String(p?._id) === String(prev?._id)) : null;
    if (updated) setPost(updated);
    else navigate(-1);
  }, [post, navigate]);

  const goBack = () => (window.history.length > 1 ? navigate(-1) : navigate("/"));

  return (
    <div className="sp-page">
      <div className="sp-main">
        <div className="sp-wrap">
          <header className="sp-bar">
            <button type="button" className="sp-back" onClick={goBack} aria-label="Go back">
              <ArrowLeft size={18} />
            </button>
            <div className="sp-bar-text">
              <h1 className="sp-title">Post</h1>
              {post?.user?.name && status === "ready" && (
                <p className="sp-sub">by {post.user.name}</p>
              )}
            </div>
          </header>

          {status === "loading" && <PostCardSkeleton />}

          {status === "ready" && post && (
            <div className="sp-card">
              <PostCard
                post={post}
                setFeeds={setFeeds}
                onShare={() => setShareOpen(true)}
                onImageClick={() => setViewerOpen(true)}
                onHeaderClick={() => navigate(`/profile/${post.user?._id}`)}
                showAlert={(message, type = "info") => setAlertData({ message, type })}
              />
            </div>
          )}

          {(status === "missing" || status === "error") && (
            <div className="sp-state">
              <span className="sp-state-icon">
                {status === "missing" ? <FileX2 size={24} /> : <RotateCw size={24} />}
              </span>
              <h2 className="sp-state-title">
                {status === "missing" ? "This post isn’t available" : "Couldn’t load this post"}
              </h2>
              <p className="sp-state-text">
                {status === "missing"
                  ? "It may have been deleted, or the author limited who can see it."
                  : "Check your connection and try again."}
              </p>
              <div className="sp-state-actions">
                {status === "error" && (
                  <button type="button" className="sp-btn sp-btn-primary" onClick={load}>Try again</button>
                )}
                <button type="button" className="sp-btn" onClick={() => navigate("/")}>Back to feed</button>
              </div>
            </div>
          )}
        </div>
      </div>

      <RightSidebar />
      <MediumSidebarToggle />

      {viewerOpen && post && (
        <PostViewer feed={[post]} currentIndex={0} onClose={() => setViewerOpen(false)} />
      )}
      {shareOpen && post && (
        <ShareModal
          post={post}
          onClose={() => setShareOpen(false)}
          onShareSuccess={(n) => setPost((p) => (p ? { ...p, sharesCount: n } : p))}
        />
      )}
      {alertData && (
        <CustomAlert message={alertData.message} type={alertData.type} onClose={() => setAlertData(null)} />
      )}
    </div>
  );
};

export default SinglePostPage;
