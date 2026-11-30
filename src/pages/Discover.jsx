import React, { useEffect, useState, useRef, useCallback, useMemo } from "react";
import axios from "axios";
import { Users, Search, X, RefreshCw, Undo2, SearchX } from "lucide-react";
import { useScrollMemory } from "../utils/pageCache";
import UserCard from "../component/UserCard";
import InfiniteScrollTrigger from "../component/InfiniteScrollTrigger";
import SkeletonUserCard from "../component/skeleton/SkeletonUserCard";

const DISCOVER_DATA_KEY = "discover_cached_data";
const DISCOVER_TIMESTAMP_KEY = "discover_cached_timestamp";
const CACHE_TTL = 10 * 60 * 1000;
const PAGE_SIZE = 20;
const SEARCH_DEBOUNCE = 320;

export default function Discover() {
  const BASE = (import.meta.env.VITE_SERVER || "").replace(/\/$/, "");

  const [input, setInput] = useState("");
  const [query, setQuery] = useState("");        // the debounced, committed term
  const [users, setUsers] = useState([]);
  const [total, setTotal] = useState(null);      // server count, when searching
  const [hasMore, setHasMore] = useState(true);
  const [loadingInitial, setLoadingInitial] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [undo, setUndo] = useState(null);        // a dismissal that can be taken back

  const pageRef = useRef(1);
  const isFetching = useRef(false);
  const seedRef = useRef(String(Date.now()));
  const searchRef = useRef(null);
  // Every request carries a sequence number; a slow reply from an older
  // keystroke must never overwrite the newest results.
  const seqRef = useRef(0);
  const abortRef = useRef(null);
  const undoTimerRef = useRef(null);

  const searching = query.trim().length > 0;

  const authHeaders = useCallback(() => {
    const t = localStorage.getItem("token");
    return t ? { Authorization: `Bearer ${t}` } : {};
  }, []);

  const normalizeArray = (data) => {
    if (!data) return [];
    if (Array.isArray(data)) return data;
    return data.suggestions || data.users || data.results || data.data || [];
  };

  /* ── Session cache: coming back shows the same people in the same order ── */
  const writeCache = useCallback((data) => {
    try {
      sessionStorage.setItem(DISCOVER_DATA_KEY, JSON.stringify(data));
      sessionStorage.setItem(DISCOVER_TIMESTAMP_KEY, String(Date.now()));
    } catch { /* storage full */ }
  }, []);

  const readCache = () => {
    try {
      const raw = sessionStorage.getItem(DISCOVER_DATA_KEY);
      const time = sessionStorage.getItem(DISCOVER_TIMESTAMP_KEY);
      if (!raw || !time) return null;
      if (Date.now() - parseInt(time, 10) > CACHE_TTL) return null;
      return JSON.parse(raw);
    } catch { return null; }
  };

  const clearCache = () => {
    sessionStorage.removeItem(DISCOVER_DATA_KEY);
    sessionStorage.removeItem(DISCOVER_TIMESTAMP_KEY);
  };

  /* ── Suggestions ────────────────────────────────────────────────── */
  const fetchSuggestions = useCallback(async (forceRefresh = false) => {
    if (isFetching.current) return;

    if (!forceRefresh) {
      const cached = readCache();
      if (cached?.length) {
        setUsers(cached);
        setTotal(null);
        setLoadingInitial(false);
        pageRef.current = Math.max(1, Math.ceil(cached.length / PAGE_SIZE));
        setHasMore(true);
        return;
      }
    }

    const seq = ++seqRef.current;
    isFetching.current = true;
    setLoadingInitial(true);
    setError("");

    try {
      const res = await axios.get(`${BASE}/api/user/suggestions`, {
        headers: authHeaders(),
        params: { page: 1, limit: PAGE_SIZE, seed: seedRef.current },
      });
      if (seq !== seqRef.current) return;
      const fetched = normalizeArray(res.data);
      setUsers(fetched);
      setTotal(null);
      writeCache(fetched);
      setHasMore(fetched.length === PAGE_SIZE);
      pageRef.current = 1;
    } catch {
      if (seq === seqRef.current) setError("We couldn't load suggestions.");
    } finally {
      if (seq === seqRef.current) setLoadingInitial(false);
      isFetching.current = false;
    }
  }, [BASE, authHeaders, writeCache]);

  /* ── Search ─────────────────────────────────────────────────────── */
  const runSearch = useCallback(async (term, { append = false } = {}) => {
    const page = append ? pageRef.current : 1;
    const seq = ++seqRef.current;

    // Drop the previous request outright — its answer is already irrelevant.
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    isFetching.current = true;
    if (append) setLoadingMore(true);
    else { setLoadingInitial(true); setError(""); }

    try {
      const res = await axios.get(`${BASE}/api/user/search`, {
        headers: authHeaders(),
        params: { q: term, page, limit: PAGE_SIZE },
        signal: controller.signal,
      });
      if (seq !== seqRef.current) return;
      const fetched = normalizeArray(res.data);
      setUsers((prev) => {
        if (!append) return fetched;
        const seen = new Set(prev.map((u) => String(u._id)));
        return [...prev, ...fetched.filter((u) => !seen.has(String(u._id)))];
      });
      setTotal(typeof res.data?.total === "number" ? res.data.total : null);
      setHasMore(fetched.length === PAGE_SIZE);
      pageRef.current = page + 1;
    } catch (err) {
      if (axios.isCancel(err) || err.name === "CanceledError") return;
      if (seq === seqRef.current) setError("We couldn't run that search.");
    } finally {
      if (seq === seqRef.current) { setLoadingInitial(false); setLoadingMore(false); }
      isFetching.current = false;
    }
  }, [BASE, authHeaders]);

  /* Typing searches on its own — no Enter required. An empty box falls
     straight back to suggestions. */
  useEffect(() => {
    const term = input.trim();
    const timer = setTimeout(() => setQuery(term), SEARCH_DEBOUNCE);
    return () => clearTimeout(timer);
  }, [input]);

  useEffect(() => {
    const term = query.trim();
    if (!term) {
      isFetching.current = false;
      fetchSuggestions(false);
      return;
    }
    if (term.length < 2) return; // one letter matches half the directory
    isFetching.current = false;
    pageRef.current = 1;
    runSearch(term);
  }, [query, fetchSuggestions, runSearch]);

  useEffect(() => () => {
    abortRef.current?.abort();
    clearTimeout(undoTimerRef.current);
  }, []);

  /* ── Load more ──────────────────────────────────────────────────── */
  const fetchMore = useCallback(async () => {
    if (!hasMore || loadingMore || loadingInitial || isFetching.current) return;

    if (searching) {
      await runSearch(query.trim(), { append: true });
      return;
    }

    const seq = ++seqRef.current;
    isFetching.current = true;
    setLoadingMore(true);
    try {
      const nextPage = pageRef.current + 1;
      const res = await axios.get(`${BASE}/api/user/suggestions`, {
        headers: authHeaders(),
        params: { page: nextPage, limit: PAGE_SIZE, seed: seedRef.current },
      });
      if (seq !== seqRef.current) return;
      const more = normalizeArray(res.data);
      if (!more.length) { setHasMore(false); return; }
      setUsers((prev) => {
        const seen = new Set(prev.map((u) => String(u._id)));
        const next = [...prev, ...more.filter((u) => !seen.has(String(u._id)))];
        writeCache(next);
        return next;
      });
      pageRef.current = nextPage;
      setHasMore(more.length === PAGE_SIZE);
    } catch {
      if (seq === seqRef.current) setError("We couldn't load more people.");
    } finally {
      if (seq === seqRef.current) setLoadingMore(false);
      isFetching.current = false;
    }
  }, [hasMore, loadingMore, loadingInitial, searching, query, runSearch, BASE, authHeaders, writeCache]);

  const { resetScroll } = useScrollMemory("discover", {
    ready: !loadingInitial && users.length > 0,
  });

  /* ── Refresh / clear ────────────────────────────────────────────── */
  const handleRefresh = () => {
    resetScroll("smooth");
    seedRef.current = String(Date.now());
    clearCache();
    setInput("");
    setQuery("");
    setIsRefreshing(true);
    isFetching.current = false;
    fetchSuggestions(true).finally(() => setTimeout(() => setIsRefreshing(false), 400));
  };

  const clearAll = () => {
    setInput("");
    setQuery("");
    searchRef.current?.focus();
  };

  /* "/" jumps to the search box, like every other search-first page. */
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey) return;
      if (["INPUT", "TEXTAREA"].includes(document.activeElement?.tagName)) return;
      e.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  /* ── Card callbacks ────────────────────────────────────────────── */
  const handleUserUpdate = useCallback((updatedUser) => {
    setUsers((prev) => {
      const next = prev.map((u) =>
        String(u._id) === String(updatedUser._id) ? { ...u, ...updatedUser } : u
      );
      writeCache(next);
      return next;
    });
  }, [writeCache]);

  /**
   * "✕" hides a suggestion for 60 days — long enough that an accidental tap
   * matters, so the action stays undoable for a few seconds before we tell
   * the server.
   */
  const handleDismiss = useCallback((dismissedId) => {
    let removed = null;
    let index = -1;
    setUsers((prev) => {
      index = prev.findIndex((u) => String(u._id) === String(dismissedId));
      if (index < 0) return prev;
      removed = prev[index];
      const next = prev.filter((_, i) => i !== index);
      writeCache(next);
      return next;
    });
    if (!removed) return;

    clearTimeout(undoTimerRef.current);
    setUndo({ user: removed, index });
    undoTimerRef.current = setTimeout(() => {
      setUndo(null);
      axios
        .post(`${BASE}/api/user/suggestions/${dismissedId}/dismiss`, {}, { headers: authHeaders() })
        .catch(() => {});
    }, 5000);
  }, [BASE, authHeaders, writeCache]);

  const undoDismiss = () => {
    clearTimeout(undoTimerRef.current);
    const snapshot = undo;
    setUndo(null);
    if (!snapshot) return;
    setUsers((prev) => {
      if (prev.some((u) => String(u._id) === String(snapshot.user._id))) return prev;
      const next = [...prev];
      next.splice(Math.min(snapshot.index, next.length), 0, snapshot.user);
      writeCache(next);
      return next;
    });
  };

  const countLabel = useMemo(() => {
    const n = searching && typeof total === "number" ? total : users.length;
    return `${n} ${n === 1 ? "person" : "people"}`;
  }, [searching, total, users.length]);

  const showEmpty = !loadingInitial && users.length === 0 && !error;

  return (
    <div className="dv">
      <div className="dv-wrap">
        <header className="dv-head">
          <div>
            <h1 className="dv-title">Discover</h1>
            <p className="dv-sub">
              People you may know — suggested from mutual connections, shared interests,
              your church role and where you live.
            </p>
          </div>
          <button
            type="button"
            className="pro-btn pro-btn-secondary"
            onClick={handleRefresh}
            disabled={isRefreshing}
          >
            <RefreshCw size={15} className={isRefreshing ? "animate-spin" : ""} />
            Refresh
          </button>
        </header>

        <form className="dv-search" role="search" onSubmit={(e) => e.preventDefault()}>
          <div className="dv-search-box">
            <Search size={16} />
            <input
              ref={searchRef}
              type="search"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Search by name, username, bio or full email"
              aria-label="Search people"
              autoComplete="off"
            />
            {input && (
              <button type="button" className="dv-search-clear" onClick={clearAll} aria-label="Clear search">
                <X size={14} />
              </button>
            )}
          </div>
        </form>

        {searching && input.trim().length === 1 && (
          <p className="dv-hint">Keep typing — searches start at two letters.</p>
        )}

        {!loadingInitial && users.length > 0 && (
          <div className="dv-meta">
            <span>
              {searching
                ? <>Results for <strong>“{query.trim()}”</strong></>
                : <strong>Suggested for you</strong>}
            </span>
            <span>{countLabel}</span>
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
                onDismiss={searching ? undefined : handleDismiss}
              />
            ))}
          </div>
        )}

        {/* Loading more keeps the shape of the grid rather than a text line. */}
        {loadingMore && (
          <div className="dv-grid" style={{ marginTop: 14 }} aria-label="Loading more people">
            {Array.from({ length: 3 }).map((_, idx) => <SkeletonUserCard key={`m-${idx}`} />)}
          </div>
        )}

        {showEmpty && (
          <div className="dv-empty">
            {searching ? <SearchX size={24} className="dv-empty-icon" /> : <Users size={24} className="dv-empty-icon" />}
            <p className="dv-empty-title">
              {searching ? "No one matches that search" : "No suggestions yet"}
            </p>
            <p className="dv-empty-text">
              {searching
                ? "Try a different name or username — or paste someone's full email address to find them directly."
                : "Suggestions appear as more people join and you make connections."}
            </p>
            {searching && (
              <button type="button" className="pro-btn pro-btn-secondary" style={{ marginTop: 14 }} onClick={clearAll}>
                Clear search
              </button>
            )}
          </div>
        )}

        {error && !loadingInitial && (
          <div className="dv-empty">
            <p className="dv-empty-title">{error}</p>
            <p className="dv-empty-text">Check your connection and try again.</p>
            <button
              type="button"
              className="pro-btn pro-btn-primary"
              style={{ marginTop: 14 }}
              onClick={() => {
                setError("");
                isFetching.current = false;
                if (searching) runSearch(query.trim());
                else fetchSuggestions(true);
              }}
            >
              Try again
            </button>
          </div>
        )}

        <InfiniteScrollTrigger onReachBottom={fetchMore} enabled={hasMore && !loadingInitial} />
      </div>

      {/* Undo a dismissal before it becomes a 60-day mute. */}
      {undo && (
        <div className="dv-undo" role="status">
          <span>Hid <strong>{undo.user.name || undo.user.username}</strong></span>
          <button type="button" onClick={undoDismiss}>
            <Undo2 size={14} /> Undo
          </button>
        </div>
      )}
    </div>
  );
}
