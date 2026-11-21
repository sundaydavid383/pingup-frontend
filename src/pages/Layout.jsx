import Sidebar from '../component/Sidebar';
import { Outlet, useLocation } from 'react-router-dom';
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

  const { pathname } = location;
  // Pages where the docked sidebar collapses to icons only.
  const iconOnlySidebar = ['/messages', '/settings', '/profile', '/discover'].some((p) => pathname.startsWith(p));

  const hideMobileNavbar =
    taskTableOpen ||
    ['/messages', '/chatbox', '/settings', '/bible', '/discover', '/profile'].some((p) => pathname.startsWith(p));

  // On mobile the sidebar overlays the page; only a docked sidebar pushes it.
  const contentLeft = !sidebarOpen || isMobile
    ? '0'
    : iconOnlySidebar ? 'var(--sidebar-icon-width)' : 'var(--sidebar-full-width)';

return user ? (
  <div className="w-full h-dvh relative no-scrollbar overflow-hidden">
    <Sidebar sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} />
    {!hideMobileNavbar && <MobileNavbar setSidebarOpen={setSidebarOpen} supportOpen={supportOpen} />}

    <div
      className={`absolute top-0 right-0 bottom-0 overflow-y-auto bg-[var(--pro-bg)]
        ${!hideMobileNavbar ? 'mobilenav_intervention' : 'pt-0'}`}
      style={{
        isolation: 'isolate',
        left: contentLeft,
        transition: 'left 300ms ease-in-out'
      }}
    >
      <Outlet />
    </div>

    {!sidebarOpen && (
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