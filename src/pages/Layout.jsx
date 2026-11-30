import Sidebar from '../component/Sidebar';
import { useLocation, useNavigate } from 'react-router-dom';
import KeepAliveOutlet from '../component/KeepAliveOutlet';
import assets from '../assets/assets';
import { Menu } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import Loading from '../component/shared/Loading';
import MobileNavbar from "../component/shared/MobileNavbar";
import "../component/shared/mobilenavbar.css";
import { useTaskTable } from '../context/TaskTableContext';
import { useSupportChat } from '../context/SupportChatContext';
import useMediaQuery from '../hooks/useMediaQuery';
import { MOBILE_QUERY, COMPACT_SIDEBAR_QUERY } from '../constants/breakpoints';
import PageGuide from '../component/shared/PageGuide';

const Layout = () => {
  const { user, sidebarOpen, setSidebarOpen } = useAuth();
  const location = useLocation();
  const { taskTableOpen } = useTaskTable();
  const { supportOpen } = useSupportChat();
  const isMobile = useMediaQuery(MOBILE_QUERY);
  const isCompact = useMediaQuery(COMPACT_SIDEBAR_QUERY);
  const navigate = useNavigate();

  const { pathname } = location;

  // Pages where the docked sidebar collapses to icons only.
  const iconOnlySidebar = isCompact || ['/messages', '/settings', '/profile', '/discover'].some((p) => pathname.startsWith(p));

  const hideMobileNavbar =
    taskTableOpen ||
    ['/messages', '/chatbox', '/groups/', '/settings', '/bible', '/discover', '/profile'].some((p) => pathname.startsWith(p) && !pathname.startsWith('/groups/join'));

  // Conversation screens have their own back button in the top-left corner.
  const isChatScreen = pathname.startsWith('/chatbox') ||
    (pathname.startsWith('/groups/') && !pathname.startsWith('/groups/join'));
  // Phones: every other page gets the slim top bar with the menu button, so a
  // floating button never sits on top of a page title or back arrow.
  const showTopbar = isMobile && !isChatScreen;

  // On mobile the sidebar overlays the page; only a docked sidebar pushes it.
  const contentLeft = !sidebarOpen || isMobile
    ? '0'
    : iconOnlySidebar ? 'var(--sidebar-icon-width)' : 'var(--sidebar-full-width)';

return user ? (
  <div className="w-full h-dvh relative no-scrollbar overflow-hidden">
    <Sidebar sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} />
    {!hideMobileNavbar && <MobileNavbar setSidebarOpen={setSidebarOpen} supportOpen={supportOpen} />}

    {/* Content area. Each main page lives in its own scrolling frame and is
        kept alive while you visit others (see KeepAliveOutlet). */}
    <div
      className="absolute top-0 right-0 bottom-0 flex flex-col overflow-hidden bg-[var(--pro-bg)]"
      style={{
        isolation: 'isolate',
        left: contentLeft,
        transition: 'left 300ms ease-in-out'
      }}
    >
      {/* Phones: a slim top bar holds the menu button, so it never sits on top of page content. */}
      {showTopbar && (
        <header className="m-topbar">
          <button type="button" className="m-topbar-btn" aria-label="Open menu" onClick={() => setSidebarOpen(true)}>
            <Menu size={20} />
          </button>
          <button type="button" className="m-topbar-brand" onClick={() => navigate('/')}>
            <img src={assets.logo} alt="" />
            <span>SpringsCircle</span>
          </button>
        </header>
      )}
      <PageGuide />
      <div className="ka-region">
        <KeepAliveOutlet frameClass={!hideMobileNavbar ? 'mobilenav_intervention' : ''} />
      </div>
    </div>

  </div>
) : (
  <Loading />
);
};

export default Layout;