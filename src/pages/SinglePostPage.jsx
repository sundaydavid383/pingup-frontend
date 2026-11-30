// src/pages/SinglePostPage.jsx — one post on its own page (shared links, notifications)
import { useParams, useNavigate, Link } from "react-router-dom";
import { useState, useEffect, useCallback, useMemo } from "react";
import { Helmet } from "react-helmet-async";
import {
  ArrowLeft, FileX2, RotateCw, Link2, Check, Share2, MessageCircle,
  Heart, Repeat2, Globe, Users, Lock, EyeOff, ChevronRight, Clock,
} from "lucide-react";
import moment from "moment";
import axiosBase from "../utils/axiosBase";
import PostCard from "../component/PostCard";
import PostViewer from "../component/PostViewer";
import ShareModal from "../component/ShareModal";
import PostCardSkeleton from "../component/shared/PostCardSkeleton";
import CustomAlert from "../component/shared/CustomAlert";
import RightSidebar from "../component/RightSidebar";
import MediumSidebarToggle from "../component/shared/MediumSidebarToggle";
import ProfileAvatar from "../component/shared/ProfileAvatar";
import formatCount from "../utils/formatCount";
import { APP_NAME } from "../constants/appConfig";
import "../styles/postcard.css";
import "../styles/single-post.css";

const AUDIENCE_LABEL = {
  public:   { label: "Public",   Icon: Globe,  hint: "Anyone can see this post" },
  friends:  { label: "Circle",   Icon: Users,  hint: "Shared with the author's circle" },
  unlisted: { label: "Unlisted", Icon: EyeOff, hint: "Only people with the link can see this" },
  private:  { label: "Only me",  Icon: Lock,   hint: "Private to the author" },
};

const SinglePostPage = () => {
  const { postId } = useParams();
  const navigate = useNavigate();
  const [post, setPost] = useState(null);
  const [status, setStatus] = useState("loading"); // loading | ready | missing | error
  const [viewerOpen, setViewerOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [alertData, setAlertData] = useState(null);
  const [copied, setCopied] = useState(false);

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

  // A fresh post id means a fresh page: don't keep the previous one's scroll.
  useEffect(() => { window.scrollTo({ top: 0 }); }, [postId]);

  const goBack = useCallback(
    () => (window.history.length > 1 ? navigate(-1) : navigate("/")),
    [navigate]
  );

  /* Escape goes back, the way a detail view should. */
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      if (viewerOpen || shareOpen) return; // those close themselves first
      goBack();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [goBack, viewerOpen, shareOpen]);

  // PostCard updates the list it came from; here that list is just this post.
  // If it removes the post (deleted / not interested), leave the page.
  const setFeeds = useCallback((updater) => {
    const prev = post;
    const next = typeof updater === "function" ? updater(prev ? [prev] : []) : updater;
    const updated = Array.isArray(next) ? next.find((p) => String(p?._id) === String(prev?._id)) : null;
    if (updated) setPost(updated);
    else goBack();
  }, [post, goBack]);

  const copyLink = async () => {
    const url = window.location.href;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // Clipboard is blocked outside a secure context — fall back to a prompt
      // the person can copy from manually.
      window.prompt("Copy this link:", url);
      return;
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  /** Native share sheet on phones; our own modal everywhere else. */
  const share = async () => {
    const data = {
      title: post?.user?.name ? `${post.user.name} on ${APP_NAME}` : APP_NAME,
      text: (post?.content || "").slice(0, 120),
      url: window.location.href,
    };
    if (navigator.share) {
      try { await navigator.share(data); return; } catch { /* dismissed */ }
    }
    setShareOpen(true);
  };

  const audience = AUDIENCE_LABEL[post?.visibility] || AUDIENCE_LABEL.public;
  const AudienceIcon = audience.Icon;

  const stats = useMemo(() => ([
    { key: "likes",    Icon: Heart,         n: post?.likesCount ?? post?.recentReactions?.length ?? 0, label: "reactions" },
    { key: "comments", Icon: MessageCircle, n: post?.commentsCount ?? 0, label: "comments" },
    { key: "shares",   Icon: Repeat2,       n: post?.sharesCount ?? 0, label: "shares" },
  ]), [post]);

  const metaDescription = useMemo(() => {
    const text = (post?.content || "").replace(/\s+/g, " ").trim();
    if (text) return text.slice(0, 160);
    if (post?.attachments?.length) return `A post with media from ${post?.user?.name || "a member"}.`;
    return `A post on ${APP_NAME}.`;
  }, [post]);

  return (
    <div className="sp-page">
      <Helmet>
        <title>
          {status === "ready" && post?.user?.name
            ? `${post.user.name} on ${APP_NAME}`
            : `Post · ${APP_NAME}`}
        </title>
        <meta name="description" content={metaDescription} />
      </Helmet>

      <div className="sp-main">
        <div className="sp-wrap">
          {/* Context bar: who wrote it, and the two things people want here. */}
          <header className="sp-bar">
            <button type="button" className="sp-back" onClick={goBack} aria-label="Go back">
              <ArrowLeft size={18} />
            </button>

            <div className="sp-bar-text">
              <h1 className="sp-title">Post</h1>
              {status === "ready" && post?.user && (
                <p className="sp-sub">
                  by{" "}
                  <Link to={`/profile/${post.user._id}`} className="sp-sub-link">
                    {post.user.name || post.user.username}
                  </Link>
                </p>
              )}
            </div>

            {status === "ready" && (
              <div className="sp-bar-actions">
                <button
                  type="button"
                  className={`sp-icon-btn${copied ? " is-done" : ""}`}
                  onClick={copyLink}
                  aria-label={copied ? "Link copied" : "Copy link to this post"}
                  title={copied ? "Copied" : "Copy link"}
                >
                  {copied ? <Check size={16} /> : <Link2 size={16} />}
                </button>
                <button
                  type="button"
                  className="sp-icon-btn"
                  onClick={share}
                  aria-label="Share this post"
                  title="Share"
                >
                  <Share2 size={16} />
                </button>
              </div>
            )}
          </header>

          {status === "loading" && <PostCardSkeleton />}

          {status === "ready" && post && (
            <>
              <div className="sp-card">
                <PostCard
                  post={post}
                  setFeeds={setFeeds}
                  onShare={() => setShareOpen(true)}
                  onImageClick={() => setViewerOpen(true)}
                  onHeaderClick={() => navigate(`/profile/${post.user?._id}`)}
                  showAlert={(message, type = "info") => setAlertData({ message, type })}
                  /* Landing here from a link or a notification almost always
                     means the conversation is the point. */
                  defaultCommentsOpen
                />
              </div>

              {/* Facts about the post, spelled out instead of implied by icons. */}
              <section className="sp-facts" aria-label="About this post">
                <div className="sp-facts-row">
                  {stats.map((stat) => (
                    <div className="sp-fact" key={stat.key}>
                      <stat.Icon size={15} />
                      <strong>{formatCount(stat.n)}</strong>
                      <span>{stat.n === 1 ? stat.label.replace(/s$/, "") : stat.label}</span>
                    </div>
                  ))}
                </div>

                <div className="sp-facts-meta">
                  <span className="sp-chip" title={audience.hint}>
                    <AudienceIcon size={13} /> {audience.label}
                  </span>
                  <span className="sp-chip" title={moment(post.createdAt).format("dddd, D MMMM YYYY [at] h:mm a")}>
                    <Clock size={13} />
                    {moment(post.createdAt).format("D MMM YYYY, h:mm a")}
                  </span>
                  {post.updatedAt && moment(post.updatedAt).diff(post.createdAt, "minutes") > 1 && (
                    <span className="sp-chip">Edited {moment(post.updatedAt).fromNow()}</span>
                  )}
                </div>
              </section>

              {post.user && (
                <Link to={`/profile/${post.user._id}`} className="sp-author-cta">
                  <ProfileAvatar user={post.user} size={42} />
                  <span className="sp-author-cta-text">
                    <strong>More from {post.user.name || post.user.username}</strong>
                    <span>Open their profile</span>
                  </span>
                  <ChevronRight size={18} />
                </Link>
              )}
            </>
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
