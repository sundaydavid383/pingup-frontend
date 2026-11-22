import React, { useEffect, useState, useRef, useCallback } from "react";
import axios from "axios";
import { Users, Search, X, RefreshCw } from "lucide-react";
import { useScrollMemory } from "../utils/pageCache";
import UserCard from "../component/UserCard";
import InfiniteScrollTrigger from "../component/InfiniteScrollTrigger";
import { useAuth } from "../context/AuthContext";
import SkeletonUserCard from "../component/skeleton/SkeletonUserCard";

const DISCOVER_DATA_KEY       = "discover_cached_data";
const DISCOVER_TIMESTAMP_KEY  = "discover_cached_timestamp";
// Relationship state (isFollowing, connectionStatus) is volatile — cache it
// for only 60 seconds so stale buttons don't linger after actions.
// Coming back within this time shows the same people in the same order;
// the refresh button always loads a fresh set.
const CACHE_TTL = 10 * 60 * 1000;

export default function Discover() {
  const BASE = (import.meta.env.VITE_SERVER || "").replace(/\/$/, "");
  const { user } = useAuth();

  const [input,            setInput]            = useState("");
  const [users,            setUsers]            = useState([]);
  const [hasMore,          setHasMore]          = useState(true);
  const [loadingInitial,   setLoadingInitial]   = useState(false);
  const [loadingMore,      setLoadingMore]      = useState(false);
  const [fetchError,       setFetchError]       = useState(false);
  const [error,            setError]            = useState("");
  const [isRefreshing,     setIsRefreshing]     = useState(false);

  const pageRef      = useRef(1);
  // isFetching ref prevents double-fetches from React strict mode / fast nav
  const isFetching   = useRef(false);
  // isSearchMode: true when user is actively searching/filtering
  const isSearchMode = useRef(false);
  const seedRef = useRef(String(Date.now())); 

  const readToken    = () => localStorage.getItem("token");
  const authHeaders  = () => {
    const t = readToken();
    return t ? { Authorization: `Bearer ${t}` } : {};
  };

  const normalizeArray = (data) => {
    if (!data) return [];
    if (Array.isArray(data)) return data;
    return data.suggestions || data.users || data.results || data.data || [];
  };

  // ── Cache helpers ─────────────────────────────────────────────────────────
  const writeCache = (data) => {
    try {
      sessionStorage.setItem(DISCOVER_DATA_KEY,      JSON.stringify(data));
      sessionStorage.setItem(DISCOVER_TIMESTAMP_KEY, String(Date.now()));
    } catch (_) { /* storage full — ignore */ }
  };

  const readCache = () => {
    try {
      const raw  = sessionStorage.getItem(DISCOVER_DATA_KEY);
      const time = sessionStorage.getItem(DISCOVER_TIMESTAMP_KEY);
      if (!raw || !time) return null;
      // Relationship state is volatile — short TTL
      if (Date.now() - parseInt(time, 10) > CACHE_TTL) return null;
      return JSON.parse(raw);
    } catch (_) { return null; }
  };

  const clearCache = () => {
    sessionStorage.removeItem(DISCOVER_DATA_KEY);
    sessionStorage.removeItem(DISCOVER_TIMESTAMP_KEY);
  };

  // ── Fetch suggestions (non-search mode) ──────────────────────────────────
  const fetchSuggestions = useCallback(async (forceRefresh = false) => {
    if (isFetching.current) return;

    // Try cache first (only on first page load, not on forced refresh)
    if (!forceRefresh) {
      const cached = readCache();
      if (cached && cached.length > 0) {
        setUsers(cached);
        setLoadingInitial(false);
        pageRef.current = Math.ceil(cached.length / 20);
        setHasMore(true);
        return;
      }
    }

    isFetching.current = true;
    setLoadingInitial(true);
    setFetchError(false);
    setError("");

    try {
      const res     = await axios.get(`${BASE}/api/user/suggestions`, {
        headers: authHeaders(),
        params:  { page: 1, limit: 20, seed: seedRef.current},
      });
      const fetched = normalizeArray(res.data);
      setUsers(fetched);
      writeCache(fetched);
      setHasMore(fetched.length === 20);
      pageRef.current = 1;
    } catch (err) {
      setError("Failed to load suggested users.");
      setFetchError(true);
    } finally {
      setLoadingInitial(false);
      isFetching.current = false;
    }
  }, [BASE]);

  // ── Search ────────────────────────────────────────────────────────────────
  const searchUsers = useCallback(async (isNewSearch = false) => {
    if (isFetching.current) return;

    const currentPage = isNewSearch ? 1 : pageRef.current;

    if (isNewSearch) {
      pageRef.current = 1;
      setHasMore(true);
      setUsers([]);
    }

    const params = new URLSearchParams({
      q:     input,
      page:  currentPage,
      limit: 20,
    });

    isFetching.current = true;
    if (currentPage === 1) setLoadingInitial(true);
    else                   setLoadingMore(true);

    try {
      const res     = await axios.get(`${BASE}/api/user/search?${params}`, {
        headers: authHeaders(),
      });
      const fetched = normalizeArray(res.data);
      if (currentPage === 1) setUsers(fetched);
      else                   setUsers((prev) => [...prev, ...fetched]);
      setHasMore(fetched.length > 0);
      if (fetched.length > 0) {
        pageRef.current = currentPage + 1;
      }
    } catch (_) {
      setFetchError(true);
    } finally {
      setLoadingInitial(false);
      setLoadingMore(false);
      isFetching.current = false;
    }
  }, [BASE, input]);

  const applySearch = () => {
    isSearchMode.current = true;
    searchUsers(true);
  };

  // ── Infinite scroll load-more ─────────────────────────────────────────────
  const fetchMore = useCallback(async () => {
    if (!hasMore || loadingMore || loadingInitial || isFetching.current) return;

    if (isSearchMode.current) {
      await searchUsers(false);
      return;
    }

    isFetching.current = true;
    setLoadingMore(true);
    try {
      const nextPage = pageRef.current + 1;
      const res      = await axios.get(`${BASE}/api/user/suggestions`, {
        headers: authHeaders(),
        params:  { page: nextPage, limit: 20, seed: seedRef.current },
      });
      const more = normalizeArray(res.data);
      if (more.length === 0) {
        setHasMore(false);
        return;
      }
      setUsers((prev) => {
        const seenIds = new Set(prev.map((u) => String(u._id)));
        const newOnes = more.filter((u) => !seenIds.has(String(u._id)));
        const updated = [...prev, ...newOnes];
        writeCache(updated);
        return updated;
      });
      pageRef.current = nextPage;
      setHasMore(more.length === 20);
    } catch (_) {
      setFetchError(true);
    } finally {
      setLoadingMore(false);
      isFetching.current = false;
    }
  }, [hasMore, loadingMore, loadingInitial, BASE, searchUsers]);

  // Return to the same spot in the list (restored once the cards are drawn).
  const { resetScroll } = useScrollMemory("discover", { ready: !loadingInitial && users.length > 0 });

  // ── Initial load ──────────────────────────────────────────────────────────
  useEffect(() => {
    isSearchMode.current = false;
    fetchSuggestions(false);
  }, []);

  // ── Refresh ───────────────────────────────────────────────────────────────
  const handleRefresh = () => {
    resetScroll("smooth");
    seedRef.current = String(Date.now()); 
    clearCache();                  // bust the cache so fresh data loads
    isSearchMode.current = false;
    setIsRefreshing(true);
    isFetching.current = false;    // allow the fetch to run
    fetchSuggestions(true).finally(() => {
      setTimeout(() => setIsRefreshing(false), 500);
    });
  };

  // ── Clear search ─────────────────────────────────────────────────────────
  const clearAll = () => {
    setInput("");
    isSearchMode.current = false;
    isFetching.current   = false;
    fetchSuggestions(true);
  };

  // ── Optimistic update from UserCard ──────────────────────────────────────
  // When a user follows/unfollows or sends/accepts a connection inside a card,
  // the card calls onUserUpdate with the updated user object.
  // We patch it in state AND in the cache so the button reflects immediately.
  // "✕" on a suggestion: remove it now, and hide that person for 60 days.
  const handleDismiss = useCallback((dismissedId) => {
    setUsers((prev) => {
      const next = prev.filter((u) => String(u._id) !== String(dismissedId));
      writeCache(next);
      return next;
    });
    axios
      .post(`${BASE}/api/user/suggestions/${dismissedId}/dismiss`, {}, {
        headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
      })
      .catch(() => {});
  }, []);

  const handleUserUpdate = useCallback((updatedUser) => {
    setUsers((prev) => {
      const next = prev.map((u) =>
        String(u._id) === String(updatedUser._id) ? { ...u, ...updatedUser } : u
      );
      writeCache(next);   // keep cache in sync
      return next;
    });
  }, []);

  const hasActiveFilter = Boolean(input.trim());

  return (
    <div className="dv">
      <div className="dv-wrap">
        <header className="dv-head">
          <div>
            <h1 className="dv-title">Discover</h1>
            <p className="dv-sub">
              People you may know — suggested from mutual connections, shared interests, your church role and where you live.
            </p>
          </div>
          <button type="button" className="pro-btn pro-btn-secondary" onClick={handleRefresh} disabled={isRefreshing}>
            <RefreshCw size={15} className={isRefreshing ? "animate-spin" : ""} />
            Refresh
          </button>
        </header>

        <form
          className="dv-search"
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            if (input.trim()) applySearch();
            else clearAll();
          }}
        >
          <div className="dv-search-box">
            <Search size={16} />
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Search by name, username, bio or full email"
              aria-label="Search people"
            />
            {input && (
              <button type="button" className="dv-search-clear" onClick={clearAll} aria-label="Clear search">
                <X size={14} />
              </button>
            )}
          </div>
          <button type="submit" className="pro-btn pro-btn-primary">Search</button>
        </form>

        {!loadingInitial && users.length > 0 && (
          <div className="dv-meta">
            <span>{hasActiveFilter && isSearchMode.current ? <>Results for <strong>“{input.trim()}”</strong></> : <strong>Suggested for you</strong>}</span>
            <span>{users.length} {users.length === 1 ? "person" : "people"}</span>
          </div>
        )}

        {loadingInitial && (
          <div className="dv-grid">
            {Array.from({ length: 6 }).map((_, idx) => <SkeletonUserCard key={idx} />)}
          </div>
        )}

        {!loadingInitial && users.length > 0 && (
          <div className="dv-grid">
            {users.map((userItem) => (
              <UserCard
                key={String(userItem._id)}
                user={userItem}
                onUserUpdate={handleUserUpdate}
                onDismiss={hasActiveFilter && isSearchMode.current ? undefined : handleDismiss}
              />
            ))}
          </div>
        )}

        {!loadingInitial && users.length === 0 && !error && (
          <div className="dv-empty">
            <Users size={24} style={{ margin: "0 auto 10px", color: "var(--pro-faint)" }} />
            <p className="dv-empty-title">{hasActiveFilter ? "No one matches that search" : "No suggestions yet"}</p>
            <p className="dv-empty-text">
              {hasActiveFilter ? "Try a different name or username." : "Suggestions appear as more people join and you make connections."}
            </p>
          </div>
        )}

        {error && !loadingInitial && (
          <div className="dv-empty">
            <p className="dv-empty-title">{error}</p>
            <p className="dv-empty-text">Check your connection and try again.</p>
          </div>
        )}

        {loadingMore && <p className="dv-loading">Loading more people…</p>}

        {fetchError && !loadingMore && (
          <div style={{ display: "flex", justifyContent: "center", padding: "20px 0" }}>
            <button
              type="button"
              className="pro-btn pro-btn-secondary"
              onClick={() => (isSearchMode.current ? searchUsers(false) : fetchMore())}
            >
              Try again
            </button>
          </div>
        )}

        <InfiniteScrollTrigger onReachBottom={fetchMore} enabled={hasMore && !loadingInitial} />
      </div>
    </div>
  );

}