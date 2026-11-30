
import { useEffect, useState, useRef, lazy, Suspense } from 'react';
import { Routes, Route, useLocation, useNavigate, Navigate } from 'react-router-dom';
import { Helmet, HelmetProvider } from "react-helmet-async";
import { APP_NAME } from './constants/appConfig';
import { log, logger } from './utils/logger';
import AuthContainer from './pages/AuthContainer';
/**
 * Each screen loads on its own. These used to be eager imports, which meant
 * the 1.4 MB entry bundle carried the chat, the feed, the profile and the
 * landing page before anyone had chosen a destination. Feed is the usual
 * landing spot for a signed-in user, so it keeps a plain static import.
 */
import Feed from './pages/Feed';
const Messages = lazy(() => import('./pages/Messages'));
const ChatBox = lazy(() => import('./pages/ChatBox'));
const Connections = lazy(() => import('./pages/Connections'));
const Discover = lazy(() => import('./pages/Discover'));
const Profile = lazy(() => import('./pages/Profile'));
const CreatePost = lazy(() => import('./pages/CreatePost'));
import { useAuth } from "./context/AuthContext";
import Layout from './pages/Layout';
import UserModal from "./component/UserModal";
import { Toaster } from 'react-hot-toast';
import Loading from './component/shared/Loading'
import Notification from "./pages/Notification"
const Portfolio = lazy(() => import('./pages/Portfolio'));
import NotFound from './pages/NotFound';
const SinglePostPage = lazy(() => import("./pages/SinglePostPage"));
import { GroupsProvider } from "./context/GroupsContext";
import { MeetProvider } from "./context/MeetContext";
import { LiveProvider } from "./context/LiveContext";
import MeetingRoom from "./component/meet/MeetingRoom";
import LiveOverlay from "./component/live/LiveOverlay";
const GroupPage = lazy(() => import('./pages/GroupPage'));
const GroupJoin = lazy(() => import('./pages/GroupJoin'));
const Meetings = lazy(() => import('./pages/Meetings'));
const MeetJoin = lazy(() => import('./pages/MeetJoin'));
const ScriptureAssistant = lazy(() => import('./pages/spiritual_life_tracker/ScriptureAssistant'));
const BibleReader = lazy(() => import('./pages/spiritual_life_tracker/BibleReader'));
import AppInstallPrompt from './pages/AppInstallPrompt';
import AuthSuccess from "./pages/AuthSuccess";
import PasswordSetupModal from './component/PasswordSetupModal';
import AccountabilityOnboarding from './component/onboarding/AccountabilityOnboarding';
import "./styles/ui.css"
import "./styles/pro.css"
import "./styles/dark.css"
import GlobalAudioModal from './component/shared/GlobalAudioModal';
import GlobalVideoModal from './component/shared/GlobalVideoModal';
const Settings = lazy(() => import('./pages/settings/Settings'));
const Spinning3DSphere = lazy(() => import('./component/Spinning3DSphere'));
const LandingPage = lazy(() => import('./pages/LandingPage'));
const CommunityPage = lazy(() => import('./pages/CommunityPage'));
const AboutPage = lazy(() => import('./pages/AboutPage'));
import { syncSubscription } from './utils/push';
import CallContainer from './component/CallUI/CallContainer';
import GlobalPipModal from './component/GlobalPipModal';
import SidebarTooltipPortal from './component/shared/SidebarTooltipPortal';
import { MoodProvider } from './store/MoodStore';
import { ScriptureProvider } from './context/ScriptureContext';
import GlobalScriptureModal from './component/shared/GlobalScriptureModal';
import GlobalBibleBar from './component/shared/GlobalBibleBar';
import InAppAlerts from './component/shared/InAppAlerts';
import LocationConsentBar from './component/shared/LocationConsentBar';
import LiveSessionSwitch from './component/shared/LiveSessionSwitch';
import { useNotificationStatusModal } from "./hooks/useNotificationStatusModal";
import NotificationStatusModal from './component/shared/NotificationStatusModal';
// Admin Dashboard Imports
const AdminLayout = lazy(() => import('@/component/Admin/Layout'));
const AdminDashboard = lazy(() => import('@/pages/Admin/Dashboard'));
const Members = lazy(() => import('@/pages/Admin/Members'));
const Posts = lazy(() => import('@/pages/Admin/Posts'));
const Flagged = lazy(() => import('@/pages/Admin/Flagged'));
const Announcements = lazy(() => import('@/pages/Admin/Announcements'));
import AdminGate from '@/component/Admin/AdminGate';
const Reports = lazy(() => import('@/pages/Admin/Reports'));
const Notifications = lazy(() => import('@/pages/Admin/Notifications'));
const AdminSettings = lazy(() => import('@/pages/Admin/Settings'));
const AdminLocations = lazy(() => import('@/pages/Admin/Locations'));
const AdminAudit = lazy(() => import('@/pages/Admin/Audit'));
import { SupportChatProvider } from './context/SupportChatContext';
import SupportDrawer from './component/shared/SupportDrawer';
const App = () => {
  const { user, setUser, token, modalOpen, setModalOpen, showPasswordModal, setShowPasswordModal, showOnboarding, setShowOnboarding } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const searchParams = new URLSearchParams(location.search);
  const oauthError = searchParams.get('error');
  const [oauthLoading, setOauthLoading] = useState(false);
  const [oauthText, setOauthText] = useState("Loading…");
  // Settings and Admin already show alert status inline — never stack the modal on them.
  const suppressNotifModal = /^\/(settings|admin)/.test(location.pathname);
  const { modalState, dndInfo, dismiss } = useNotificationStatusModal({ suppress: suppressNotifModal });

useEffect(() => {
    // ✅ OAuth loading check runs unconditionally regardless of SW support
    const loading = sessionStorage.getItem("oauth_loading");
    const text = sessionStorage.getItem("oauth_text");
    if (loading === "true") {
      setOauthLoading(true);
      setOauthText(text || "Loading…");
    }

    if (!('serviceWorker' in navigator)) return;

    const messageHandler = (event) => {
      if (!event.data?.type) return;

      switch (event.data.type) {
        case 'NAVIGATE':
          // Notification clicked while the app was already open
          if (event.data.url) navigate(event.data.url);
          break;
        case 'PUSH_RECEIVED':
          window.dispatchEvent(new CustomEvent('pushReceived', { detail: event.data.payload }));
          break;
        case 'CALL_FROM_NOTIFICATION':
          // Answered (or opened) from the device notification while this
          // window was already running. The call is re-delivered over the
          // socket; useCallManager auto-accepts when this flag is set.
          if (event.data.accept && event.data.callId) {
            sessionStorage.setItem('autoAcceptCall', event.data.callId);
            // If it's already ringing in this window, answer it now — the
            // socket won't re-deliver a call we already know about.
            window.dispatchEvent(new CustomEvent('answerCallFromNotification', {
              detail: { callId: event.data.callId },
            }));
          }
          break;
        case 'SCROLL_TO_MESSAGE':
          sessionStorage.setItem('scrollToMessage', event.data.messageId);
          if (event.data.chatId) sessionStorage.setItem('scrollToChatId', event.data.chatId);
          break;
        case 'REPLY_TO_MESSAGE':
          sessionStorage.setItem('replyToMessage', event.data.messageId);
          if (event.data.chatId) sessionStorage.setItem('replyToChatId', event.data.chatId);
          break;
        default:
          log('📬 Unknown message type:', event.data.type);
      }
    };

    navigator.serviceWorker.addEventListener('message', messageHandler);

    // Opening the app clears the unread badge on its icon (installed app).
    const clearBadge = () => {
      if (document.visibilityState !== 'visible') return;
      try { navigator.clearAppBadge?.(); } catch { /* unsupported */ }
    };
    clearBadge();
    document.addEventListener('visibilitychange', clearBadge);
    return () => {
      navigator.serviceWorker.removeEventListener('message', messageHandler);
      document.removeEventListener('visibilitychange', clearBadge);
    };
  }, [navigate]);

  // Opened from an incoming-call push: "Answer" auto-accepts once the call
  // is re-delivered over the socket. Strip the params so a reload won't repeat it.
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const callId = params.get('incomingCall');
    if (!callId) return;
    if (params.get('accept') === '1') sessionStorage.setItem('autoAcceptCall', callId);
    params.delete('incomingCall');
    params.delete('accept');
    const qs = params.toString();
    navigate(location.pathname + (qs ? `?${qs}` : ''), { replace: true });
  }, [location.search, location.pathname, navigate]);



  // Keep this device's push subscription registered to the signed-in user.
  // Never prompts: asking for permission is done from a button (modal/settings).
  useEffect(() => {
    if (!user?._id || !token) return;
    syncSubscription();
  }, [user?._id, token]);

  const toTitleCase = (str) => {
    return str
      ?.toLowerCase()
      .split(" ")
      .map(word => word.charAt(0).toUpperCase() + word.slice(1))
      .join(" ")
  };


  useEffect(() => {
    const disableImageContextMenu = (e) => {
      if (e.target.tagName === 'IMG') {
        e.preventDefault();
      }
    };

    const disableImageDrag = (e) => {
      if (e.target.tagName === 'IMG') {
        e.preventDefault();
      }
    }

    document.addEventListener("contextmenu", disableImageContextMenu);
    document.addEventListener("dragstart", disableImageDrag);

    return () => {
      document.removeEventListener("contextmenu", disableImageContextMenu);
      document.removeEventListener("dragstart", disableImageDrag);
    }
  }, []);

  useEffect(() => {
    document.title = modalOpen ? toTitleCase(user?.name) : `${APP_NAME} – News Feed`;
    const originalOverflow = document.body.style.overflow;
    if (modalOpen) document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = originalOverflow;
    };
  }, [modalOpen, user]);

  // Auto-show onboarding after password modal closes if user hasn't completed onboarding
  useEffect(() => {
    if (!showPasswordModal && user && user.onboardingCompleted === false && !showOnboarding) {
      setShowOnboarding(true);
    }
  }, [showPasswordModal, user, showOnboarding, setShowOnboarding]);



  return (
    <MoodProvider>
      <ScriptureProvider>
        <SupportChatProvider>
        <CallContainer user={user}>
        <GroupsProvider>
        <MeetProvider>
        <LiveProvider>
          <Helmet>
            <title>{APP_NAME} - Newsprings Youth</title>
            <meta name="description" content={`Connect spiritually, share scriptures, and grow with ${APP_NAME}.`} />
          </Helmet>

          {modalOpen && <UserModal user={user} onClose={() => setModalOpen(false)} />}
          <Toaster />

          <AppInstallPrompt />

          {/* Messages and activity that land while the app is open: the
              service worker stays quiet for a visible tab, so these are the
              alerts you actually see. They follow the same settings as push. */}
          <InAppAlerts enabled={Boolean(user)} />

          {/* We ask for location ourselves, in plain words, before the
              browser's own panel ever appears — see LocationConsentBar. */}
          <LocationConsentBar enabled={Boolean(user)} />

          {/* One live session per person, however many tabs are open: offers
              to move a call or broadcast here instead of starting a second. */}
          {user && <LiveSessionSwitch />}

          {/* Media that outlives its post: a feed video or voice note that
              scrolls out of view keeps playing in these floating cards. */}
          <GlobalAudioModal />
          <GlobalVideoModal />

          {oauthLoading && <Loading text={oauthText} />}

          {/* Global PiP Modal - renders outside of RightSidebar */}
          <GlobalPipModal />

          {/* Group calls and live video stay open while you move around the app */}
          {user && <MeetingRoom />}
          {user && <LiveOverlay />}

          {/* Global Scripture Modal */}
          <GlobalScriptureModal />
          <GlobalBibleBar enabled={Boolean(user)} />

          <SidebarTooltipPortal />

          <PasswordSetupModal
            isOpen={showPasswordModal}
            onClose={() => setShowPasswordModal(false)}
            token={token}
            onSuccess={() => setShowPasswordModal(false)}
          />
          <NotificationStatusModal
            modalState={suppressNotifModal ? null : modalState}
            dndInfo={dndInfo}
            onDismiss={dismiss}
            onGoToSettings={() => navigate("/settings?tab=notifications")}
          />

          <AccountabilityOnboarding
            isOpen={showOnboarding}
            onClose={() => setShowOnboarding(false)}
            token={token}
            onSuccess={(data) => {
              console.log("🎉 [App.jsx] Onboarding API response received:", data);

              // Update user state with new onboarding data
              if (data?.user) {
                console.log("📝 [App.jsx] Updating user state with:", data.user);
                const updatedUser = data.user;

                // Update AuthContext user state
                setUser(updatedUser);

                // Sync to localStorage for persistence
                localStorage.setItem("springsCircleUser", JSON.stringify(updatedUser));
                console.log("💾 [App.jsx] User synced to localStorage");

                // Close modal
                setShowOnboarding(false);
                console.log("✅ [App.jsx] Modal closed, onboarding complete!");
              } else {
                console.error("❌ [App.jsx] No user data in response:", data);
                setShowOnboarding(false);
              }
            }}
          />

        <Suspense fallback={<Loading text="Loading…" />}>
        <Routes>

          {/* Public or Auth route */}
          <Route path="/auth/success" element={<AuthSuccess />} />

          {/* Public Pages */}
          <Route path="/community" element={<CommunityPage />} />
          <Route path="/about" element={<AboutPage />} />

          {/* Landing Page - visible before login */}
          <Route path="/" element={!user ? <LandingPage /> : <Layout />}>
            {user && <Route index element={<Feed />} />}
            {user && <Route path="scriptures" element={<ScriptureAssistant currentUser={user} />} />}
            {user && (
              <Route path="bible">
                <Route index element={<BibleReader />} />
                <Route path=":book/:chapter" element={<BibleReader />} />
                <Route path=":book/:chapter/:verse" element={<BibleReader />} />
              </Route>
            )}
            {user && <Route path="messages" element={<Messages />} />}
            {user && <Route path="chatbox/:userId" element={<ChatBox />} />}
            {user && <Route path="groups/join/:code" element={<GroupJoin />} />}
            {user && <Route path="groups/:groupId" element={<GroupPage />} />}
            {user && <Route path="meetings" element={<Meetings />} />}
            {user && <Route path="meet/:code" element={<MeetJoin />} />}
            {user && <Route path="connections" element={<Connections />} />}
            {user && <Route path="discover" element={<Discover />} />}
            {user && <Route path="profile" element={<Profile />} />}
            {user && <Route path="profile/:profileId" element={<Profile />} />}

            {user && <Route path="create-post" element={<CreatePost />} />}
            {user && <Route path="notification" element={<Notification userId={user?._id} />} />}
            {user && <Route path='portfolio' element={<Portfolio />} />}
            {user && <Route path="post/:postId" element={<SinglePostPage />} />}
            {user && <Route path="settings" element={<Settings />} />}
          </Route>

          {/* Public profile page for unauthenticated users */}
          {!user && <Route path="profile/:profileId" element={<Profile />} />}

          {/* Auth page - for login/signup */}
          <Route path="/auth" element={!user ? <AuthContainer initialError={oauthError} /> : <Navigate to="/" />} />

          {/* Admin Dashboard Routes */}
          {user && (
            <Route path="/admin" element={<AdminGate><AdminLayout /></AdminGate>}>
              <Route index element={<AdminDashboard />} />
              <Route path="dashboard" element={<Navigate to="/admin" replace />} />
              <Route path="members" element={<Members />} />
              <Route path="posts" element={<Posts />} />
              <Route path="flagged" element={<Flagged />} />
              <Route path="reports" element={<Reports />} />
              <Route path="announcements" element={<Announcements />} />
              <Route path="notifications" element={<Notifications />} />
              <Route path="locations" element={<AdminLocations />} />
              <Route path="audit" element={<AdminAudit />} />
              <Route path="settings" element={<AdminSettings />} />
            </Route>
          )}

          {/* 3D Sphere Demo */}
          <Route path="/sphere" element={<Spinning3DSphere />} />

          {/* 404 Not Found */}
          <Route path="*" element={<NotFound />} />

        </Routes>
        </Suspense>
          <SupportDrawer />
        </LiveProvider>
        </MeetProvider>
        </GroupsProvider>
          </CallContainer>
          </SupportChatProvider>
        </ScriptureProvider>
      </MoodProvider>
  );
};

export default App;