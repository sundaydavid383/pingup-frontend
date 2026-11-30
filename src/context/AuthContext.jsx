import React, { createContext, useContext, useState, useEffect } from "react";
import axiosBase from "../utils/axiosBase";
import { useMessageContext } from "./MessageContext"; // 🟩 import MessageContext hook
import { useNotificationContext } from "./NotificationContext";
import { detachDeviceOnLogout } from "../utils/push";
import { prepareForAccount } from "../utils/accountSwitch";
import { clearSeenGuideCache } from "../utils/pageGuideSeen";

const AuthContext = createContext();
export const useAuth = () => useContext(AuthContext);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(() => {
    const saved = localStorage.getItem("springsCircleUser");
    const returning = saved ? JSON.parse(saved) : null;
    console.log("🔄 [AuthContext] Initializing from localStorage:", {
      hasUser: !!returning,
      userId: returning?._id,
      username: returning?.username,
      onboardingCompleted: returning?.onboardingCompleted
    });
    return returning;
  });

  const [token, setToken] = useState(() => {
    const savedToken = localStorage.getItem("token");
    console.log("🔑 [AuthContext] Token from localStorage:", savedToken ? "EXISTS" : "MISSING");
    return savedToken || null;
  });
  const [modalOpen, setModalOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  // Survives the one-time reload after an account switch (see login()).
  const [showPasswordModal, setShowPasswordModal] = useState(() => {
    try {
      const pending = sessionStorage.getItem("sc:needs-password-setup") === "1";
      sessionStorage.removeItem("sc:needs-password-setup");
      return pending;
    } catch {
      return false;
    }
  });
  const [showOnboarding, setShowOnboarding] = useState(false);


 const { resetUnread, unreadMessages } = useMessageContext();
 const {
  addNotification,
  notifications,
  markAllRead,
  markAsRead,
  unreadCount,
  loadingNotifications,
  setLoadingNotifications,
  pollNotifications,
} = useNotificationContext();

const fetchNotifications = pollNotifications;
const messageUnreadCount = Object.values(unreadMessages).reduce(
  (acc, arr) => acc + (Array.isArray(arr) ? arr.length : 0),
  0
);
const totalUnreadCount = unreadCount + messageUnreadCount;


const handleRead = async (notificationId) => {
  if (!notificationId) return;

  // Mark as read locally in NotificationContext immediately (this now syncs with backend)
  await markAsRead(notificationId);

  console.log(`✅ Notification ${notificationId} marked as read`);
};


  // 📌 Mark notification as read


  // 💾 Keep user & token in localStorage
  useEffect(() => {
    if (user && token) {
      console.log("💾 [AuthContext] Persisting user to localStorage:", {
        userId: user._id,
        username: user.username,
        onboardingCompleted: user.onboardingCompleted
      });
      localStorage.setItem("springsCircleUser", JSON.stringify(user));
      localStorage.setItem("token", token);
    } else {
      console.log("🗑️  [AuthContext] Clearing localStorage (logout)");
      localStorage.removeItem("springsCircleUser");
      localStorage.removeItem("token");
    }
  }, [user, token]);

  const login = async (userData, token, options = {}) => {
    // A different account was signed in on this browser before: clear all of
    // its cached data first, then reload so no in-memory state carries over.
    const switched = await prepareForAccount(userData?._id);
    if (switched) {
      localStorage.setItem("springsCircleUser", JSON.stringify(userData));
      localStorage.setItem("token", token);
      if (options.needsPasswordSetup === true || userData?.password === null) {
        try { sessionStorage.setItem("sc:needs-password-setup", "1"); } catch { /* ignore */ }
      }
      window.location.replace("/");
      return;
    }

    console.log("🔐 [AuthContext] Login called with userData:", {
      id: userData?._id,
      name: userData?.name,
      onboardingCompleted: userData?.onboardingCompleted
    });

    setUser(userData);
    setToken(token);
    localStorage.setItem("token", token);
    // Let token-dependent providers (notifications) refetch immediately.
    setTimeout(() => window.dispatchEvent(new Event("authChanged")), 0);

    const needsPasswordSetup = options.needsPasswordSetup === true || userData?.password === null;
    setShowPasswordModal(needsPasswordSetup);

    // Check if user needs onboarding (explicitly check if NOT true)
    // This handles undefined, null, and false cases correctly
    const needsOnboarding = userData?.onboardingCompleted !== true;
    console.log("📋 [AuthContext] Onboarding check - needsOnboarding:", needsOnboarding, "value was:", userData?.onboardingCompleted);

    if (needsOnboarding) {
      console.log("🎯 [AuthContext] Showing onboarding modal");
      setShowOnboarding(true);
    } else {
      console.log("✅ [AuthContext] User already completed onboarding");
      setShowOnboarding(false);
    }
  };

  const updateUser = (newData) => {
    setUser(newData);
  };

  const logout = () => {
    console.log("🚪 [AuthContext] Logout initiated");
    // Detach this device's push subscription while we still have a token.
    detachDeviceOnLogout().catch(() => {});
    setUser(null);
    setToken(null);
    setShowPasswordModal(false);
    setShowOnboarding(false);
    //setUnreadCount(0);
    resetUnread(); // 🟩 clear unread messages on logout
    clearSeenGuideCache(); // next account reads its own page-guide record
  };

  // Expired / revoked session (axios 401 or socket "accountSuspended"):
  // log out in-app instead of hard-reloading the page.
  useEffect(() => {
    const onExpired = () => {
      setUser(null);
      setToken(null);
      setShowPasswordModal(false);
      setShowOnboarding(false);
      resetUnread();
    };
    window.addEventListener("sessionExpired", onExpired);
    return () => window.removeEventListener("sessionExpired", onExpired);
  }, [resetUnread]);


  return (
    <AuthContext.Provider
      value={{
        user,
        setUser,
        token,
        login,
        updateUser,
        logout,
        modalOpen,
        setModalOpen,
        sidebarOpen,
        setSidebarOpen,
        showPasswordModal,
        setShowPasswordModal,
        showOnboarding,
        setShowOnboarding,
        notifications,
        unreadCount: totalUnreadCount,
        loadingNotifications,
        fetchNotifications,
        handleRead,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};
