import React, { useState } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import {
  Home, MessageSquareText, Users, Compass, User, Bell, Mic, BookOpen,
  Settings, LogOut, LifeBuoy, ShieldCheck, Video,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useMessageSeen } from "../../MessageSeenContext";
import useMediaQuery from "../hooks/useMediaQuery";
import { MOBILE_QUERY } from "../constants/breakpoints";
import { useSupportChat } from "../context/SupportChatContext";
import { useSidebarTooltip } from "./shared/SidebarTooltipPortal";
import ActionNotifier from "./shared/ActionNotifier";

const MenuItems = ({ setSidebarOpen, collapsed = false }) => {
  const { user, unreadCount: unreadNotifications, logout } = useAuth();
  const { totalUnreadCount } = useMessageSeen();
  const isSmallScreen = useMediaQuery(MOBILE_QUERY);
  const navigate = useNavigate();
  const { showTooltip, hideTooltip } = useSidebarTooltip();
  const { setSupportOpen } = useSupportChat();
  const [confirmLogout, setConfirmLogout] = useState(false);

  const sections = [
    {
      label: "Community",
      items: [
        { to: "/", label: "Home", icon: Home, end: true },
        { to: "/messages", label: "Messages", icon: MessageSquareText, badge: totalUnreadCount },
        { to: "/notification", label: "Notifications", icon: Bell, badge: unreadNotifications },
        { to: "/connections", label: "Connections", icon: Users },
        { to: "/discover", label: "Discover", icon: Compass },
        { to: "/meetings", label: "Meetings", icon: Video },
        { to: `/profile/${user?._id}`, label: "Profile", icon: User },
      ],
    },
    {
      label: "Scripture",
      items: [
        { to: "/bible", label: "Bible", icon: BookOpen },
        { to: "/scriptures", label: "Voice search", icon: Mic },
      ],
    },
  ];

  const tip = (e, label) => {
    if (!collapsed || !e.currentTarget) return;
    const r = e.currentTarget.getBoundingClientRect();
    showTooltip(label, r.right + 8, r.top + r.height / 2);
  };
  const closeOnMobile = () => {
    if (isSmallScreen && typeof setSidebarOpen === "function") setSidebarOpen(false);
  };

  const badge = (n) => (n > 99 ? "99+" : n);

  return (
    <>
      {sections.map((section, i) => (
        <React.Fragment key={section.label}>
          {collapsed ? (i > 0 && <hr className="sb-sep" />) : <div className="sb-section">{section.label}</div>}
          {section.items.map(({ to, label, icon: Icon, badge: count, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) => `sb-item ${isActive ? "active" : ""}`}
              onClick={closeOnMobile}
              onMouseEnter={(e) => tip(e, label)}
              onMouseLeave={hideTooltip}
              aria-label={collapsed ? label : undefined}
            >
              <span className="sb-icon">
                <Icon />
                {collapsed && count > 0 && <span className="sb-dot" />}
              </span>
              {!collapsed && <span>{label}</span>}
              {!collapsed && count > 0 && <span className="pro-badge">{badge(count)}</span>}
            </NavLink>
          ))}
        </React.Fragment>
      ))}

      {collapsed ? <hr className="sb-sep" /> : <div className="sb-section">Account</div>}

      {/* Admins and moderators only */}
      {["admin", "moderator"].includes(user?.role) && (
        <NavLink
          to="/admin"
          className={({ isActive }) => `sb-item ${isActive ? "active" : ""}`}
          onClick={closeOnMobile}
          onMouseEnter={(e) => tip(e, "Admin console")}
          onMouseLeave={hideTooltip}
          aria-label={collapsed ? "Admin console" : undefined}
        >
          <span className="sb-icon"><ShieldCheck /></span>
          {!collapsed && <span>Admin console</span>}
        </NavLink>
      )}

      <NavLink
        to="/settings"
        className={({ isActive }) => `sb-item ${isActive ? "active" : ""}`}
        onClick={closeOnMobile}
        onMouseEnter={(e) => tip(e, "Settings")}
        onMouseLeave={hideTooltip}
        aria-label={collapsed ? "Settings" : undefined}
      >
        <span className="sb-icon"><Settings /></span>
        {!collapsed && <span>Settings</span>}
      </NavLink>

      <button
        type="button"
        className="sb-item"
        onClick={() => { setSupportOpen(true); closeOnMobile(); }}
        onMouseEnter={(e) => tip(e, "Help & support")}
        onMouseLeave={hideTooltip}
        aria-label={collapsed ? "Help & support" : undefined}
      >
        <span className="sb-icon"><LifeBuoy /></span>
        {!collapsed && <span>Help &amp; support</span>}
      </button>

      <button
        type="button"
        className="sb-item is-danger"
        onClick={() => setConfirmLogout(true)}
        onMouseEnter={(e) => tip(e, "Log out")}
        onMouseLeave={hideTooltip}
        aria-label={collapsed ? "Log out" : undefined}
      >
        <span className="sb-icon"><LogOut /></span>
        {!collapsed && <span>Log out</span>}
      </button>

      {confirmLogout && (
        <ActionNotifier
          action="logout"
          onConfirm={async () => {
            setConfirmLogout(false);
            await logout();
            navigate("/auth");
          }}
          onCancel={() => setConfirmLogout(false)}
        />
      )}
    </>
  );
};

export default MenuItems;
