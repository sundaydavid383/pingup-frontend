import { createContext, useContext, useState, useCallback, useEffect, useRef, useMemo } from "react";
import axiosBase from "../utils/axiosBase";

const NotificationContext = createContext();

const NOTIFICATION_CATEGORIES = {
  INBOX: "inbox",
  COMMENTS: "comments",
  FOLLOWING: "following",
  CALLS: "calls",
  PROFILE: "profile",
  MESSAGES: "messages",
};

const CATEGORY_LABELS = {
  inbox: "Inbox",
  comments: "Comments",
  following: "Following",
  calls: "Calls",
  profile: "Profile",
  messages: "Messages",
};

export const READ_ON_VIEW_CATEGORIES = new Set([
  NOTIFICATION_CATEGORIES.INBOX,
  NOTIFICATION_CATEGORIES.COMMENTS,
  NOTIFICATION_CATEGORIES.FOLLOWING,
  NOTIFICATION_CATEGORIES.PROFILE,
]);

const POLL_MS = 60_000;
const catOf = (n) => n.category || NOTIFICATION_CATEGORIES.INBOX;
const idOf = (n) => n._id || n.id || n.notificationId;

export const NotificationProvider = ({ children }) => {
  const [notifications, setNotifications] = useState([]);
  const [loadingNotifications, setLoadingNotifications] = useState(true);
  const [lastFetched, setLastFetched] = useState(null);
  const [activeCategory, setActiveCategory] = useState(NOTIFICATION_CATEGORIES.INBOX);
  const isFetchingRef = useRef(false);
  // Ids removed locally while a server delete is in flight — a poll that
  // races the delete must not resurrect them.
  const pendingDeletesRef = useRef(new Set());

  const fetchNotifications = useCallback(async () => {
    if (isFetchingRef.current || !localStorage.getItem("token")) {
      setLoadingNotifications(false);
      return;
    }
    isFetchingRef.current = true;
    try {
      const res = await axiosBase.get("/api/notifications");
      if (res.data.success && Array.isArray(res.data.notifications)) {
        const fresh = res.data.notifications.filter((n) => !pendingDeletesRef.current.has(n._id));
        setNotifications((prev) => {
          const prevById = new Map(prev.map((n) => [idOf(n), n]));
          return fresh.map((n) => {
            const prior = prevById.get(n._id);
            // Keep optimistic "read" + live-only fields (sender avatar etc.)
            return prior ? { ...prior, ...n, isRead: n.isRead || prior.isRead } : n;
          });
        });
        setLastFetched(new Date());
      }
    } catch (err) {
      console.error("Fetch notifications error:", err.message);
    } finally {
      setLoadingNotifications(false);
      isFetchingRef.current = false;
    }
  }, []);

  // Initial fetch, refetch on login, reconnect and when the tab comes back.
  useEffect(() => {
    fetchNotifications();
    const onVisible = () => document.visibilityState === "visible" && fetchNotifications();
    const onStorage = (e) => e.key === "token" && fetchNotifications();
    window.addEventListener("socketReconnected", fetchNotifications);
    window.addEventListener("authChanged", fetchNotifications);
    window.addEventListener("storage", onStorage);
    document.addEventListener("visibilitychange", onVisible);
    // Fallback poll — sockets deliver in real time; skip while hidden.
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") fetchNotifications();
    }, POLL_MS);
    return () => {
      clearInterval(timer);
      window.removeEventListener("socketReconnected", fetchNotifications);
      window.removeEventListener("authChanged", fetchNotifications);
      window.removeEventListener("storage", onStorage);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [fetchNotifications]);

  // Called by the socket handler for live notifications.
  const addNotification = useCallback((notif) => {
    const id = idOf(notif);
    if (id && pendingDeletesRef.current.has(id)) return;
    setNotifications((prev) => {
      const idx = prev.findIndex((n) => idOf(n) === id);
      if (idx === -1) return [{ ...notif, _id: id }, ...prev];
      // Upsert: grouped notifications arrive with the same id but an updated
      // count / entities / text. Replace in place and keep an optimistic read.
      const next = prev.slice();
      next[idx] = { ...prev[idx], ...notif, _id: id, isRead: notif.isRead || prev[idx].isRead };
      return next;
    });
  }, []);

  const markAllRead = useCallback(async () => {
    setNotifications((prev) => prev.map((n) => (n.isRead ? n : { ...n, isRead: true })));
    try {
      await axiosBase.put("/api/notifications/read-all");
    } catch (err) {
      console.error("markAllRead error:", err.message);
    }
  }, []);

  const markCategoryAsRead = useCallback(async (category) => {
    let changed = false;
    setNotifications((prev) =>
      prev.map((n) => {
        if (catOf(n) !== category || n.isRead) return n;
        changed = true;
        return { ...n, isRead: true };
      })
    );
    if (!changed) return;
    try {
      await axiosBase.put(`/api/notifications/category/${category}/read`);
    } catch (err) {
      console.error("markCategoryAsRead error:", err.message);
    }
  }, []);

  const markAsRead = useCallback(async (id) => {
    setNotifications((prev) => prev.map((n) => (idOf(n) === id ? { ...n, isRead: true } : n)));
    try {
      await axiosBase.put(`/api/notifications/${id}/read`);
    } catch (err) {
      console.error("markAsRead error:", err.message);
    }
  }, []);

  const deleteNotification = useCallback(async (id) => {
    pendingDeletesRef.current.add(id);
    setNotifications((prev) => prev.filter((n) => idOf(n) !== id));
    try {
      await axiosBase.delete(`/api/notifications/${id}`);
    } catch (err) {
      console.error("deleteNotification error:", err.message);
    } finally {
      setTimeout(() => pendingDeletesRef.current.delete(id), POLL_MS * 2);
    }
  }, []);

  const deleteCategoryNotifications = useCallback(async (category) => {
    setNotifications((prev) => {
      prev.filter((n) => catOf(n) === category).forEach((n) => pendingDeletesRef.current.add(idOf(n)));
      return prev.filter((n) => catOf(n) !== category);
    });
    try {
      await axiosBase.delete(`/api/notifications/category/${category}`);
    } catch (err) {
      console.error("deleteCategory error:", err.message);
    }
  }, []);

  // ─── Derived data (single pass) ───────────────────────────────────────────
  const { notificationsByCategory, unreadCountByCategory, unreadCount } = useMemo(() => {
    const grouped = {};
    const counts = {};
    Object.values(NOTIFICATION_CATEGORIES).forEach((c) => {
      grouped[c] = [];
      counts[c] = 0;
    });
    let unread = 0;
    for (const n of notifications) {
      const c = catOf(n);
      (grouped[c] || (grouped[c] = [])).push(n);
      if (!n.isRead) {
        counts[c] = (counts[c] || 0) + 1;
        unread++;
      }
    }
    return { notificationsByCategory: grouped, unreadCountByCategory: counts, unreadCount: unread };
  }, [notifications]);

  const getNotificationsByCategory = useCallback(
    (category) => notificationsByCategory[category] || [],
    [notificationsByCategory]
  );
  const activeNotifications = useMemo(
    () => notificationsByCategory[activeCategory] || [],
    [notificationsByCategory, activeCategory]
  );

  const value = useMemo(
    () => ({
      notifications,
      addNotification,
      markAllRead,
      markAsRead,
      deleteNotification,
      unreadCount,
      NOTIFICATION_CATEGORIES,
      CATEGORY_LABELS,
      activeCategory,
      setActiveCategory,
      activeNotifications,
      notificationsByCategory,
      getNotificationsByCategory,
      markCategoryAsRead,
      deleteCategoryNotifications,
      unreadCountByCategory,
      loadingNotifications,
      setLoadingNotifications,
      lastFetched,
      pollNotifications: fetchNotifications,
    }),
    [
      notifications, addNotification, markAllRead, markAsRead, deleteNotification, unreadCount,
      activeCategory, activeNotifications, notificationsByCategory, getNotificationsByCategory,
      markCategoryAsRead, deleteCategoryNotifications, unreadCountByCategory, loadingNotifications,
      lastFetched, fetchNotifications,
    ]
  );

  return <NotificationContext.Provider value={value}>{children}</NotificationContext.Provider>;
};

export const useNotificationContext = () => useContext(NotificationContext);
