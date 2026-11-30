import React, { useEffect, useState, useRef, useCallback } from "react";
import DOMPurify from "dompurify";
import moment from "moment";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import axiosBase from "../utils/axiosBase";
import { Trash2, Pencil, SendHorizonal, Loader2, MoreHorizontal, Heart, ChevronDown, X } from "lucide-react";
import formatCount from "../utils/formatCount";
import "../styles/postcard.css";
import CommentText from "./shared/CommentText";
import CommentSkeleton from "./skeleton/CommentSkeleton";
import ProfileAvatar from "./shared/ProfileAvatar";
import CustomAlert from "./shared/CustomAlert";

export default function CommentSection({ postId, commentsCount, initial = [], onCommentAdded }) {
  const { user: currentUser, token } = useAuth() || {};
  const navigate = useNavigate();

  const [comments, setComments] = useState(initial || []);
  const [loading, setLoading] = useState(false);
  const [posting, setPosting] = useState(false);
  const [text, setText] = useState("");
  const [highlightIndex, setHighlightIndex] = useState(0);
  const [showAll, setShowAll] = useState(true);
  const [openMenuId, setOpenMenuId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [alert, setAlert] = useState({ open: false, message: "", type: "error" });
  const [editingText, setEditingText] = useState("");
  const [updatingId, setUpdatingId] = useState(null);
  const [editError, setEditError] = useState("");
  const [replyTo, setReplyTo] = useState(null);
  const [expandedReplies, setExpandedReplies] = useState({});
  const [likingId, setLikingId] = useState(null);
  const [showLikersTooltip, setShowLikersTooltip] = useState(null);
  const rootComments = comments.filter(c => !c.parent);
  const replies = comments.filter(c => c.parent);

  // Check if current user has liked a comment
  const isLiked = useCallback((comment) => {
    if (!currentUser?._id || !comment.likes) return false;
    return comment.likes.some(id => id === currentUser._id || id === currentUser?._id);
  }, [currentUser]);

  // Handle like/unlike with optimistic UI and debounce
  const handleLike = async (commentId) => {
    if (!currentUser) return navigate("/signin");
    if (likingId) return; // Prevent spam

    const comment = comments.find(c => c._id === commentId);
    if (!comment) return;

    const wasLiked = isLiked(comment);
    const newLikesCount = wasLiked ? (comment.likesCount || 1) - 1 : (comment.likesCount || 0) + 1;

    // Optimistic update
    setLikingId(commentId);
    setComments(prev => prev.map(c => {
      if (c._id === commentId) {
        const newLikes = wasLiked 
          ? (c.likes || []).filter(id => id !== currentUser._id && id !== currentUser?._id)
          : [...(c.likes || []), currentUser._id || currentUser?._id];
        return { ...c, likes: newLikes, likesCount: newLikesCount };
      }
      return c;
    }));

    try {
      if (wasLiked) {
        await axiosBase.delete(
          `/api/posts/${postId}/comments/${commentId}/like`,
          { headers: { Authorization: `Bearer ${token}` } }
        );
      } else {
        await axiosBase.post(
          `/api/posts/${postId}/comments/${commentId}/like`,
          {},
          { headers: { Authorization: `Bearer ${token}` } }
        );
      }
    } catch (err) {
      // Revert on error
      setComments(prev => prev.map(c => {
        if (c._id === commentId) {
          const revertedLikes = wasLiked
            ? [...(c.likes || []), currentUser._id || currentUser?._id]
            : (c.likes || []).filter(id => id !== currentUser._id && id !== currentUser?._id);
          return { ...c, likes: revertedLikes, likesCount: wasLiked ? (c.likesCount || 1) : ((c.likesCount || 0) - 1 < 0 ? 0 : c.likesCount - 1) };
        }
        return c;
      }));
      console.error("Like error:", err);
    } finally {
      setLikingId(null);
    }
  };

  const toggleReplies = (commentId) => {
    setExpandedReplies(prev => ({
      ...prev,
      [commentId]: !prev[commentId]
    }));
  };

  const inputRef = useRef(null);
  const editInputRef = useRef(null);
  const intervalRef = useRef(null);
  const menuRefs = useRef({});

  useEffect(() => {
    function handleClickOutside(e) {
      if (!openMenuId) return;
      const menuEl = menuRefs.current[openMenuId];
      if (menuEl && !menuEl.contains(e.target)) {
        setOpenMenuId(null);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [openMenuId]);

  const fetchComments = async () => {
    if (!postId) return;
    setLoading(true);
    try {
      const res = await axiosBase.get(`/api/posts/${postId}/comments`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      setComments(res.data.comments ?? res.data.data ?? []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchComments();
  }, [postId]);

  useEffect(() => {
    if (!showAll && rootComments.length > 1) {
      intervalRef.current = setInterval(() => {
        setHighlightIndex((prev) => (prev + 1) % rootComments.length);
      }, 5000);
      return () => clearInterval(intervalRef.current);
    }
  }, [rootComments, showAll]);

  const handlePost = async () => {
    if (!currentUser) return navigate("/signin");
    const trimmed = text.trim();
    if (!trimmed) return;

    setPosting(true);
    const tempId = `temp-${Date.now()}`;
    const optimistic = {
      _id: tempId,
      text: trimmed,
      createdAt: new Date().toISOString(),
      user: currentUser,
      parent: replyTo?._id || null,
      pending: true,
    };
    setComments([optimistic, ...comments]);
    setText("");
    inputRef.current?.blur();

    try {
      const res = await axiosBase.post(
        `/api/posts/${postId}/comments`,
        { text: trimmed, parent: replyTo?._id || null },
        { headers: token ? { Authorization: `Bearer ${token}` } : {} }
      );
      const created = res.data.comment ?? res.data.data ?? res.data;
      setComments((prev) =>
        prev.map((c) => (c._id === tempId ? { ...created, pending: false } : c))
      );
      setReplyTo(null);
      onCommentAdded && onCommentAdded(created);
    } catch (err) {
      const restricted = err?.response?.data?.code === "COMMENTS_RESTRICTED";
      setComments((prev) =>
        restricted
          // Not allowed at all — drop it rather than offering a retry.
          ? prev.filter((c) => c._id !== tempId)
          : prev.map((c) => (c._id === tempId ? { ...c, pending: false, failed: true } : c))
      );
      setAlert({
        open: true,
        message: restricted ? err.response.data.message : "Failed to post – try again",
        type: "error"
      });
      console.error(err);
    } finally {
      setPosting(false);
    }
  };

  const handleEditSubmit = async (commentId) => {
    if (!editingText.trim()) return;
    setUpdatingId(commentId);
    setEditError("");

    try {
      await axiosBase.put(
        `/api/posts/${postId}/comments/${commentId}`,
        { text: editingText },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      setComments(prev =>
        prev.map(c =>
          c._id === commentId ? { ...c, text: editingText, isEdited: true } : c
        )
      );
      setEditingId(null);
    } catch (err) {
      console.error(err);
      setEditError("Failed to edit comment");
    } finally {
      setUpdatingId(null);
    }
  };

  const handleDelete = async (commentId) => {
    if (!token) return navigate("/signin");
    setDeletingId(commentId);
    try {
      await axiosBase.delete(
        `/api/posts/${postId}/comments/${commentId}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      setComments((prev) => prev.filter((com) => com._id !== commentId));
      if (openMenuId === commentId) setOpenMenuId(null);
    } catch (err) {
      console.error(err);
      setAlert({
        open: true,
        message: err?.response?.data?.message || "Failed to delete comment",
        type: "error",
      });
    } finally {
      setDeletingId(null);
    }
  };

  // Build nested comment structure
  const buildCommentTree = (comments) => {
    const commentMap = {};
    const rootComments = [];

    comments.forEach(comment => {
      commentMap[comment._id] = { ...comment, replies: [] };
    });

    comments.forEach(comment => {
      if (comment.parent) {
        const parentId = comment.parent._id || comment.parent;
        if (commentMap[parentId]) {
          commentMap[parentId].replies.push(commentMap[comment._id]);
        }
      } else {
        rootComments.push(commentMap[comment._id]);
      }
    });

    return rootComments;
  };

  const commentTree = buildCommentTree(comments);

  const displayedComments = showAll ? commentTree : [commentTree[highlightIndex]].filter(Boolean);

  // Render one comment and (optionally) its thread of replies
  const renderComment = (comment, isReply = false) => {
    const commentReplies = comment.replies || [];
    const isExpanded = expandedReplies[comment._id];
    const liked = isLiked(comment);
    const authorName = comment.user?.name || comment.user?.full_name || comment.user?.username;

    return (
      <div key={comment._id} className={`cs-comment ${isReply ? "is-reply" : ""}`}>
        <div className="cs-row">
          <div className="cs-avatar">
            <ProfileAvatar
              user={{
                _id: comment.user?._id,
                name: authorName || "U",
                profilePicUrl: comment.user?.profilePicUrl,
                profilePicBackground: comment.user?.profilePicBackground,
              }}
              size={isReply ? 28 : 34}
            />
          </div>

          <div className="cs-main">
            {editingId === comment._id ? (
              <div className="cs-edit">
                <textarea
                  value={editingText}
                  onChange={(e) => {
                    if (e.target.value.length <= 500) setEditingText(e.target.value);
                    const el = editInputRef.current;
                    if (el) {
                      el.style.height = "auto";
                      el.style.height = Math.min(el.scrollHeight, 150) + "px";
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      handleEditSubmit(comment._id);
                    }
                    if (e.key === "Escape") setEditingId(null);
                  }}
                  autoFocus
                  rows={1}
                  maxLength={300}
                  ref={editInputRef}
                  className="cs-field"
                />
                <div className="cs-edit-actions">
                  <button onClick={() => setEditingId(null)} className="cs-btn cs-btn--ghost">Cancel</button>
                  <button onClick={() => handleEditSubmit(comment._id)} className="cs-btn cs-btn--solid">
                    {updatingId === comment._id ? <Loader2 size={14} className="animate-spin" /> : "Save"}
                  </button>
                </div>
                {editError && <div className="cs-error">{editError}</div>}
              </div>
            ) : (
              <div className="cs-bubble">
                <div className="cs-meta">
                  <span
                    className="cs-name"
                    onClick={() => comment.user?._id && navigate(`/profile/${comment.user._id}`)}
                  >
                    {authorName}
                  </span>
                  <span className="cs-time">
                    {moment(comment.createdAt).fromNow()}
                    {comment.isEdited && " · edited"}
                  </span>
                </div>
                <div className="cs-text">
                  <CommentText text={DOMPurify.sanitize(comment.text)} isEdited={comment.isEdited} maxChars={500} />
                </div>
              </div>
            )}

            {/* Actions */}
            {editingId !== comment._id && (
              <div className="cs-actions">
                <div className="relative">
                  <button
                    onClick={() => handleLike(comment._id)}
                    disabled={likingId === comment._id}
                    className={`cs-link ${liked ? "is-liked" : ""}`}
                    aria-pressed={liked}
                  >
                    {likingId === comment._id ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <Heart size={13} fill={liked ? "currentColor" : "none"} />
                    )}
                    {liked ? "Liked" : "Like"}
                    {comment.likesCount > 0 && <span className="cs-count">{formatCount(comment.likesCount)}</span>}
                  </button>

                  {/* Recent likers tooltip */}
                  {comment.recentLikes && comment.recentLikes.length > 0 && (
                    <div
                      className="absolute left-0 bottom-full mb-2 z-50"
                      onMouseEnter={() => setShowLikersTooltip(comment._id)}
                      onMouseLeave={() => setShowLikersTooltip(null)}
                    >
                      <div className={`cs-tooltip ${showLikersTooltip === comment._id ? "is-open" : ""}`}>
                        {comment.recentLikes.slice(0, 3).map((like, idx) => (
                          <div key={idx}>{like.user?.name || like.user?.full_name || like.user?.username}</div>
                        ))}
                        {comment.likesCount > 3 && (
                          <div className="cs-tooltip-more">+{comment.likesCount - 3} more</div>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                <span className="cs-sep" aria-hidden="true" />

                <button
                  onClick={() => {
                    setEditingId(null);
                    setReplyTo(comment);
                    inputRef.current?.focus();
                  }}
                  className="cs-link"
                >
                  Reply
                </button>

                {comment.user?._id === currentUser?._id && (
                  <div className="relative ml-auto" ref={(el) => (menuRefs.current[comment._id] = el)}>
                    <button
                      onClick={() => setOpenMenuId(openMenuId === comment._id ? null : comment._id)}
                      className="cs-icon-btn"
                      aria-label="Comment options"
                    >
                      <MoreHorizontal size={16} />
                    </button>
                    {openMenuId === comment._id && (
                      <div className="cs-menu">
                        <button
                          onClick={() => {
                            setEditingId(comment._id);
                            setEditingText(comment.text);
                            setOpenMenuId(null);
                          }}
                        >
                          <Pencil size={14} />
                          Edit
                        </button>
                        <button
                          onClick={() => handleDelete(comment._id)}
                          disabled={deletingId === comment._id}
                          className="is-danger"
                        >
                          {deletingId === comment._id ? (
                            <Loader2 size={14} className="animate-spin" />
                          ) : (
                            <Trash2 size={14} />
                          )}
                          Delete
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Pending / failed status */}
            {comment.pending && (
              <div className="cs-status"><Loader2 size={12} className="animate-spin" /> Sending…</div>
            )}
            {comment.failed && (
              <button onClick={handlePost} className="cs-status is-failed">
                Couldn&apos;t post. Tap to retry
              </button>
            )}

            {/* Replies */}
            {commentReplies.length > 0 && (
              <div className="cs-thread">
                <button onClick={() => toggleReplies(comment._id)} className="cs-thread-toggle">
                  <ChevronDown size={14} className={isExpanded ? "rotate-180" : ""} />
                  {isExpanded ? "Hide" : "View"} {commentReplies.length}{" "}
                  {commentReplies.length === 1 ? "reply" : "replies"}
                </button>

                {isExpanded && (
                  <div className="cs-replies">
                    {commentReplies.map((reply) => renderComment(reply, true))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="cs-root">
      {/* Header */}
      <div className="cs-header">
        <h3>
          Comments <span>{formatCount(commentsCount || comments.length)}</span>
        </h3>
        {rootComments.length > 1 && (
          <button onClick={() => setShowAll(!showAll)} className="cs-link">
            {showAll ? "Show one" : "Show all"}
          </button>
        )}
      </div>

      {/* Composer */}
      <div className="cs-composer">
        <div className="cs-avatar">
          <ProfileAvatar
            user={{
              _id: currentUser?._id,
              name: currentUser?.full_name || currentUser?.name || "You",
              profilePicUrl: currentUser?.profilePicUrl,
              profilePicBackground: currentUser?.profilePicBackground,
            }}
            size={34}
          />
        </div>
        <div className="cs-main">
          {replyTo && (
            <div className="cs-replying">
              <span>
                Replying to <strong>@{replyTo.user?.username || replyTo.user?.full_name}</strong>
              </span>
              <button onClick={() => setReplyTo(null)} className="cs-icon-btn" aria-label="Cancel reply">
                <X size={14} />
              </button>
            </div>
          )}
          <div className={`cs-input ${replyTo ? "has-reply" : ""}`}>
            <textarea
              ref={inputRef}
              value={text}
              onChange={(e) => {
                if (e.target.value.length <= 500) setText(e.target.value);
                const el = inputRef.current;
                if (el) {
                  el.style.height = "auto";
                  el.style.height = Math.min(el.scrollHeight, 150) + "px";
                }
              }}
              placeholder={currentUser ? (replyTo ? "Write a reply…" : "Add a comment…") : "Sign in to comment"}
              disabled={!currentUser || posting}
              rows={1}
              maxLength={500}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handlePost();
                }
              }}
            />
            <button
              onClick={handlePost}
              disabled={!text.trim() || posting}
              className="cs-send"
              aria-label="Post comment"
            >
              {posting ? <Loader2 size={16} className="animate-spin" /> : <SendHorizonal size={16} />}
            </button>
          </div>
        </div>
      </div>

      {/* Comments list */}
      <div className="cs-list" aria-live="polite" aria-label="Comments section">
        {loading ? (
          <>
            {Array.from({ length: commentsCount <= 3 ? commentsCount : 3 }).map((_, i) => (
              <CommentSkeleton key={i} />
            ))}
          </>
        ) : displayedComments.length === 0 ? (
          <div className="cs-empty">No comments yet. Start the conversation.</div>
        ) : (
          displayedComments.map((comment) => renderComment(comment))
        )}
      </div>

      {alert.open && (
        <CustomAlert
          message={alert.message}
          type={alert.type}
          onClose={() => setAlert({ ...alert, open: false })}
        />
      )}
    </div>
  );
}
