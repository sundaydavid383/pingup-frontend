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
import { MOBILE_QUERY } from '../constants/breakpoints';

const Layout = () => {
  const { user, sidebarOpen, setSidebarOpen } = useAuth();
  const location = useLocation();
  const { taskTableOpen } = useTaskTable();
  const { supportOpen } = useSupportChat();
  const isMobile = useMediaQuery(MOBILE_QUERY);
  const navigate = useNavigate();

  const { pathname } = location;

  // Pages where the docked sidebar collapses to icons only.
  const iconOnlySidebar = ['/messages', '/settings', '/profile', '/discover'].some((p) => pathname.startsWith(p));

  const hideMobileNavbar =
    taskTableOpen ||
    ['/messages', '/chatbox', '/groups/', '/settings', '/bible', '/discover', '/profile'].some((p) => pathname.startsWith(p) && !pathname.startsWith('/groups/join'));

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
      {isMobile && !hideMobileNavbar && (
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
      <div className="ka-region">
        <KeepAliveOutlet frameClass={!hideMobileNavbar ? 'mobilenav_intervention' : ''} />
      </div>
    </div>

    {/* Group chats have their own back button in that corner. */}
    {!sidebarOpen && hideMobileNavbar && !pathname.startsWith('/groups/') && (
      <Menu
        className="fixed top-1 left-1 z-[50] bg-white rounded-md shadow w-10 h-10 p-2 text-gray-600 sm:hidden cursor-pointer"
        onClick={() => setSidebarOpen(true)}
      />
    )}
  </div>
) : (
  <Loading />
);
};

export default Layout;