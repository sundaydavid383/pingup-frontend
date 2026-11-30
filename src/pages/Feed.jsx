import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { Megaphone, X, PenLine } from "lucide-react";
import axios from "axios";
import Loading from "../component/shared/Loading";
import StoriesBar from "../component/StoriesBar";
import { useNavigate } from "react-router-dom";
import PostCard from "../component/PostCard";
import location from "../utils/location";
import { useAuth } from "../context/AuthContext";
import PostViewer from "../component/PostViewer";
import PostWrapper from "../component/shared/PostWrapper";
import MediaViewer from "../component/shared/MediaViewer";
import ShareModal from "../component/ShareModal";
import PostCardSkeleton from "../component/shared/PostCardSkeleton";
import RightSidebar from "../component/RightSidebar";
import assets from "../assets/assets";
import MediumSidebarToggle from "../component/shared/MediumSidebarToggle";
import RefreshButton from "../component/shared/RefreshButton";
import CustomAlert from "../component/shared/CustomAlert";
import { EmptyFeed } from "../component/staterep/EmptyFeed";
import CreatePostTrigger from "../component/shared/CreatePostTrigger";
import LiveNowStrip from "../component/live/LiveNowStrip";
import LiveOrMeet from "../component/live/LiveOrMeet";
import DailyGuidance from "../component/accountability/DailyGuidance";
import "../styles/postcard.css";
import { readCache, writeCache, stampCache, useScrollMemory } from "../utils/pageCache";
// ✅ Use your existing socket from SocketContext
import { useSocket } from "../context/SocketContext";

// ─── Remove InfiniteScrollTrigger import — we no longer use it ───
// import InfiniteScrollTrigger from "../component/InfiniteScrollTrigger";
// ─── Remove useInView import — replaced by a manual IntersectionObserver ───
// import useInView from "../hooks/useInView";

const Feed = () => {
  const { user, token } = useAuth();
  const BASE = import.meta.env.VITE_SERVER;

  const [feeds, setFeeds] = useState([]);
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [error, setError] = useState(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const [showSidebar, setShowSidebar] = useState(false);
  const [selectedMediaIndex, setSelectedMediaIndex] = useState(0);
  const [selectedPostIndex, setSelectedPostIndex] = useState(null);
  const [showShareModal, setShowShareModal] = useState(false);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [viewerIndex, setViewerIndex] = useState(0);
  const [currentPost, setCurrentPost] = useState(null);
  const [sharesCount, setSharesCount] = useState(0);
  const [alert, setAlert] = useState({ show: false, message: "", type: "info" });
  const [newPostsBanner, setNewPostsBanner] = useState(false);
  const newPostIdsRef = useRef(new Set());

  const pageRef = useRef(1);
  const sessionIdRef = useRef(null);
  const mainRef = useRef(null);
  // ✅ FIX 1 & 2: loadingMoreRef lives here at the top — one stable ref, never recreated
  const loadingMoreRef = useRef(false);
  // ✅ FIX 5: One sentinel ref for the IntersectionObserver — replaces both
  //    InfiniteScrollTrigger and useInView so only one trigger fires
  const sentinelRef = useRef(null);
  // When the posts on screen were loaded from the server (drives the cache clock).
  const fetchedAtRef = useRef(0);

  const navigate = useNavigate();
  const showAlert = (message, type = "info") => setAlert({ show: true, message, type });

  const authHeaders = useMemo(
    () => ({ Authorization: `Bearer ${token}` }),
    [token]
  );
  const { socket } = useSocket();
  const dedupePosts = (posts = []) => {
    const seen = new Set();
    return Array.isArray(posts)
      ? posts.filter((post) => {
          const id = post?._id?.toString();
          if (!id || seen.has(id)) return false;
          seen.add(id);
          return true;
        })
      : [];
  };

  const getLocation = useCallback(
    async (userId) => {
      if (!userId) return;
      try {
        // Raises the consent bar if we've never been granted a position;
        // returns what we last knew (or nothing) rather than prompting.
        const { latitude, longitude, city, country } = await location({ reason: "feed" });
        if (!latitude && !city) return; // nothing to send yet
        await axios.get(`${BASE}api/user/getlocation`, {
          params: { userId, currentCity: city, country, latitude, longitude },
          headers: { Authorization: `Bearer ${token}` },
        });
      } catch (err) {
        console.error("❌ Location error:", err.message);
      }
    },
    [BASE, token]
  );

  // ✅ FIX 1: setLoadingMoreBoth is gone. We update ref AND state inline inside
  //    fetchFeeds itself, so there's no stale-function problem at all.

  const fetchFeeds = useCallback(
    async (reset = false) => {
      // ✅ FIX 2 (part a): Guard uses the ref — never stale
      if (loadingMoreRef.current) return;

      try {
        if (reset) {
          pageRef.current = 1;
          sessionIdRef.current = null;
        }

        // ✅ FIX 1 & 2 (part b): Update BOTH ref and state right here — no helper needed
        if (reset) {
          setLoadingInitial(true);
        } else {
          loadingMoreRef.current = true;  // block re-entry immediately (sync)
          setLoadingMore(true);           // update UI (async)
        }

        const params = { page: pageRef.current, limit: 10 };
        if (!reset && sessionIdRef.current) {
          params.sessionId = sessionIdRef.current;
        }

        const res = await axios.get(`${BASE}api/posts/feed`, {
          params,
          headers: authHeaders,
        });

        const { posts = [], hasMore: backendHasMore, sessionId } = res.data;

        if (sessionId) sessionIdRef.current = sessionId;

        if (reset) {
          setFeeds(dedupePosts(posts));
          fetchedAtRef.current = Date.now();
        } else {
          setFeeds((prev) => dedupePosts([...prev, ...posts]));
        }

        setHasMore(backendHasMore ?? false);
        if (backendHasMore) pageRef.current += 1;

      } catch (err) {
        console.error("Feed fetch error:", err.message);
        if (reset) {
          // Offline / server error: keep showing the last feed we had.
          const cached = readCache(`feed:${user?._id}`, 0);
          if (cached?.posts?.length) setFeeds(dedupePosts(cached.posts));
        }
        setError("Failed to load live feed, showing fallback data.");
        setHasMore(false);
      } finally {
        // ✅ FIX 2 (part c): ALWAYS reset BOTH ref and state in finally
        loadingMoreRef.current = false;
        setLoadingInitial(false);
        setLoadingMore(false);
      }
    },
    [authHeaders, BASE, user?._id]
    // ✅ loadingMoreRef intentionally NOT in deps — refs are stable and never need to be
  );

  // ✅ FIX 5: Single IntersectionObserver — replaces InfiniteScrollTrigger + useInView.
  //    Observes a tiny invisible div at the bottom of the feed list.
  //    Only one thing watches the sentinel, so only one fetch fires per scroll event.
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry.isIntersecting && hasMore && !loadingMoreRef.current && !loadingInitial) {
          console.log("👁️ Sentinel visible — fetching more");
          fetchFeeds(false);
        }
      },
      {
        // ✅ Use mainRef.current as root so it watches scroll inside the feed div,
        //    not the window. Without this, the observer fires based on window viewport
        //    and may never trigger inside a scrollable div.
        root: mainRef.current,
        rootMargin: "0px",
        threshold: 0.1,
      }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
    // Re-run when hasMore or loadingInitial change so the callback has fresh values
  }, [hasMore, loadingInitial, fetchFeeds]);

// ✅ FIX 3: Socket effect — getSocket now imported correctly at the top of the file
  useEffect(() => {
    if (!socket || !user?._id) return;

    const handleNewPost = (data) => {
      if (data?.authorId === user._id?.toString()) return;
      const postId = data?.postId;
      if (!postId) return;
      // Only show banner for posts we haven't already announced
      if (newPostIdsRef.current.has(postId)) return;
      newPostIdsRef.current.add(postId);
      // Prevent unbounded growth — keep last 100 announced post IDs
      if (newPostIdsRef.current.size > 100) {
        const first = newPostIdsRef.current.values().next().value;
        newPostIdsRef.current.delete(first);
      }
      console.log("📡 New post detected:", data);
      setNewPostsBanner(true);
    };

    socket.on("newPostCreated", handleNewPost);
    return () => socket.off("newPostCreated", handleNewPost);
  }, [socket, user?._id]);

  const handleShareUpdate = (postId, newCount) => {
    setFeeds((prev) =>
      prev.map((p) => (p._id === postId ? { ...p, sharesCount: newCount } : p))
    );
  };

  // ── Cache: coming back to the feed shows exactly what you were reading ──
  // The feed is only reloaded from the server when the cache is older than
  // FEED_TTL, or when you tap Refresh / "New posts" (or right after posting).
  const FEED_KEY = "feed";
  const FEED_TTL = 15 * 60 * 1000;
  const JUST_POSTED_KEY = "just_posted";
  const JUST_POSTED_TTL = 60 * 1000;

  // Starts remembering the scroll position as soon as posts are on screen,
  // and puts you back where you were when they came from the cache.
  const { resetScroll } = useScrollMemory(FEED_KEY, { ref: mainRef, ready: !loadingInitial && feeds.length > 0 });

  const handleRefresh = () => {
    setIsRefreshing(true);
    setNewPostsBanner(false);
    newPostIdsRef.current.clear();
    resetScroll("smooth");
    fetchFeeds(true);
  };

  useEffect(() => {
    if (!loadingInitial && isRefreshing) {
      setTimeout(() => setIsRefreshing(false), 500);
    }
  }, [loadingInitial, isRefreshing]);

  // Latest callbacks via refs, so the init effect only re-runs when the user changes.
  const fetchFeedsRef = useRef(fetchFeeds);
  const getLocationRef = useRef(getLocation);
  useEffect(() => { fetchFeedsRef.current = fetchFeeds; }, [fetchFeeds]);
  useEffect(() => { getLocationRef.current = getLocation; }, [getLocation]);

  useEffect(() => {
    const initializeFeed = async () => {
      if (!user?._id) return;

      // Just published a post: show the fresh feed from the top so it's there.
      const justPostedRaw = sessionStorage.getItem(JUST_POSTED_KEY);
      if (justPostedRaw) {
        sessionStorage.removeItem(JUST_POSTED_KEY);
        try {
          const { post: newPost, timestamp } = JSON.parse(justPostedRaw);
          if (newPost && Date.now() - timestamp < JUST_POSTED_TTL) {
            resetScroll("auto");
            await fetchFeedsRef.current(true);
            getLocationRef.current(user._id);
            return;
          }
        } catch { /* ignore */ }
      }

      const cached = readCache(`${FEED_KEY}:${user._id}`, FEED_TTL);
      if (cached?.posts?.length) {
        // Same posts, same "load more" position, same scroll spot — no request.
        pageRef.current = cached.page || 1;
        sessionIdRef.current = cached.sessionId || null;
        fetchedAtRef.current = cached.fetchedAt || Date.now();
        setHasMore(cached.hasMore ?? true);
        setFeeds(dedupePosts(cached.posts));
        setLoadingInitial(false);
        return; // location was already sent on the first visit
      }

      // Nothing cached (or it's too old): load fresh, from the top.
      resetScroll("auto");
      await fetchFeedsRef.current(true);
      getLocationRef.current(user._id);
    };

    initializeFeed();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?._id]);

  // Keep the cache in step with what's on screen (likes, new pages, deletions…).
  useEffect(() => {
    if (!user?._id || loadingInitial || !feeds?.length) return;
    const key = `${FEED_KEY}:${user._id}`;
    writeCache(key, {
      posts: feeds,
      page: pageRef.current,
      sessionId: sessionIdRef.current,
      hasMore,
      fetchedAt: fetchedAtRef.current,
    });
    // The cache clock starts when the posts were fetched, not on every like.
    if (fetchedAtRef.current && Date.now() - fetchedAtRef.current < 2000) stampCache(key);
  }, [feeds, hasMore, loadingInitial, user?._id]);

  return (
    <div className="w-full h-full no-scrollbar bg-[var(--off-white)] flex justify-center relative overflow-hidden">
      <div className="w-full h-full no-scrollbar flex gap-0">
        <main
          ref={mainRef}
          className="page-container flex-1 h-full overflow-y-auto py-4 sm:py-8 mx-auto box-border overflow-x-hidden
            [&::-webkit-scrollbar]:hidden no-scrollbar [-ms-overflow-style:none] [scrollbar-width:none]"
        >
          <RefreshButton
            onRefresh={handleRefresh}
            isRefreshing={isRefreshing}
            scrollTargetRef={mainRef}
          />

          {newPostsBanner && (
            <button type="button" onClick={handleRefresh} className="feed-pill feed-pill--new">
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.25} d="M5 10l7-7m0 0l7 7m-7-7v18" />
              </svg>
              New posts
            </button>
          )}

          <StoriesBar />

          <div className="max-w-[500px] xl:max-w-[560px] 2xl:max-w-[640px] mx-auto px-2 sm:px-0">
            <LiveOrMeet />
            <LiveNowStrip />
          </div>

          {error && (
            <div className="feed-pill feed-pill--error">{error}</div>
          )}

          {user && (
            <div className="max-w-[500px] xl:max-w-[560px] 2xl:max-w-[640px] mx-auto px-2 sm:px-4">
              <DailyGuidance user={user} />
            </div>
          )}

          <div className="max-w-[500px] xl:max-w-[560px] 2xl:max-w-[640px] mx-auto">
            <CreatePostTrigger />
          </div>

          <div className="space-y-4 py-4 no-scrollbar pb-25 relative max-w-[500px] xl:max-w-[560px] 2xl:max-w-[640px] mx-auto">
            {loadingInitial ? (
              <PostCardSkeleton />
            ) : feeds?.length === 0 ? (
              <EmptyFeed />
            ) : (
              feeds?.map((post, i) => (
                <PostWrapper
                  key={post._id}
                  index={i}
                  post={post}
                  onOpenPost={(i) => setSelectedPostIndex(i)}
                  onOpenMedia={(mediaIndex) => {
                    setCurrentPost(post);
                    setViewerOpen(true);
                    setViewerIndex(mediaIndex);
                    setSelectedMediaIndex(mediaIndex);
                  }}
                >
                  {({ handleClick }) => (
                    <PostCard
                      post={post}
                      setFeeds={setFeeds}
                      onShare={() => {
                        setCurrentPost(post);
                        setShowShareModal(true);
                      }}
                      onImageClick={(index) => handleClick("image", index)}
                      onHeaderClick={() => handleClick("header")}
                      sharedBy={post.sharedForMe ? post.sharedBy : null}
                      sharedMessage={post.sharedForMe ? post.sharedMessage : null}
                      showAlert={showAlert}
                    />
                  )}
                </PostWrapper>
              ))
            )}

            {/* ✅ FIX 5: Single sentinel div — the IntersectionObserver above watches this.
                Remove <InfiniteScrollTrigger> entirely. This div is invisible (h-1)
                and sits at the bottom of the list. When it scrolls into view inside
                mainRef, the observer fires fetchFeeds(false). */}
            <div ref={sentinelRef} style={{ height: "1px" }} aria-hidden="true" />
          </div>

          {/* ✅ Remove <InfiniteScrollTrigger> — sentinel above replaces it */}

          {loadingMore && (
            <div className="loading-dots">
              <div className="dot"></div>
              <div className="dot"></div>
              <div className="dot"></div>
            </div>
          )}
        </main>

        <RightSidebar />
        <MediumSidebarToggle />

        {viewerOpen && (
          <MediaViewer
            post={currentPost}
            initialIndex={viewerIndex}
            onClose={() => setViewerOpen(false)}
          />
        )}

        {alert.show && (
          <CustomAlert
            message={alert.message}
            type={alert.type}
            onClose={() => setAlert({ ...alert, show: false })}
          />
        )}

        {selectedPostIndex !== null && (
          <PostViewer
            feed={feeds}
            currentIndex={selectedPostIndex}
            onClose={() => setSelectedPostIndex(null)}
            onNavigate={(i) => setSelectedPostIndex(i)}
          />
        )}


        {showShareModal && currentPost && (
          <ShareModal
            post={currentPost}
            onClose={() => setShowShareModal(false)}
            onShareSuccess={(newCount) => handleShareUpdate(currentPost._id, newCount)}
          />
        )}
      </div>
    </div>
  );
};

export default Feed;