import React from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { PenSquare } from "lucide-react";
import assets from "../assets/assets";
import MenuItems from "./MenuItems";
import { useAuth } from "../context/AuthContext";
import UserProfileButton from "./UserProfileButton";
import { useSidebarTooltip } from "./shared/SidebarTooltipPortal";
import useMediaQuery from "../hooks/useMediaQuery";
import { MOBILE_QUERY, COMPACT_SIDEBAR_QUERY } from "../constants/breakpoints";

// Pages that need the room — the sidebar shows icons only there.
const ICON_ONLY = ["/messages", "/settings", "/discover", "/profile"];

const Sidebar = React.forwardRef(({ sidebarOpen, setSidebarOpen }, ref) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const { showTooltip, hideTooltip } = useSidebarTooltip();

  const isMobile = useMediaQuery(MOBILE_QUERY);
  const isCompact = useMediaQuery(COMPACT_SIDEBAR_QUERY);
  // Icons only on pages that need the room, and on every page at tablet widths.
  // The phone drawer always shows labels.
  const collapsed = !isMobile && (isCompact || ICON_ONLY.some((p) => location.pathname.startsWith(p)));

  // Only react when the breakpoint is actually crossed (not on every resize,
  // which fires when the mobile URL bar or keyboard changes the height).
  React.useEffect(() => {
    setSidebarOpen(!isMobile);
  }, [isMobile, setSidebarOpen]);

  // On mobile the sidebar is a drawer — close it after navigating.
  React.useEffect(() => {
    if (isMobile) setSidebarOpen(false);
  }, [location.pathname, isMobile, setSidebarOpen]);

  const tip = (e, label) => {
    if (!collapsed || !e.currentTarget) return;
    const r = e.currentTarget.getBoundingClientRect();
    showTooltip(label, r.right + 8, r.top + r.height / 2);
  };

  return (
    <>
      {sidebarOpen && isMobile && <div className="sb-overlay" onClick={() => setSidebarOpen(false)} />}

      <aside
        ref={ref}
        className={`sb ${collapsed ? "is-collapsed w-20" : "w-56 md:w-60 lg:w-64"} ${isMobile && sidebarOpen ? "is-drawer" : ""} ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
        aria-label="Main navigation"
      >
        <div className="sb-brand" onClick={() => navigate("/")} role="link" tabIndex={0}
          onKeyDown={(e) => e.key === "Enter" && navigate("/")}>
          <img src={assets.logo} alt="SpringsCircle" />
          {!collapsed && <span>SpringsCircle</span>}
        </div>

        {/* Always visible, right under the logo */}
        <div className="sb-cta">
          <Link
            to="/create-post"
            className="pro-btn pro-btn-primary pro-btn-block"
            onMouseEnter={(e) => tip(e, "Create post")}
            onMouseLeave={hideTooltip}
            aria-label="Create post"
          >
            <PenSquare size={17} />
            {!collapsed && <span>Create post</span>}
          </Link>
        </div>

        <nav className="sb-nav">
          <MenuItems setSidebarOpen={setSidebarOpen} collapsed={collapsed} />
        </nav>

        {user && (
          <div className="sb-footer">
            <UserProfileButton isCollapsed={collapsed} showTooltip={showTooltip} hideTooltip={hideTooltip} />
          </div>
        )}
      </aside>
    </>
  );
});

export default Sidebar;
