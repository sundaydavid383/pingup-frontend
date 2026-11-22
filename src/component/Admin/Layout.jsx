import React, { useEffect, useState } from "react";
import { NavLink, Outlet, Link, useLocation } from "react-router-dom";
import {
  LayoutDashboard, Users, FileText, Flag, ShieldAlert, Megaphone, Send, Settings, Menu, X, ArrowLeft,
  MapPinOff, ScrollText, Lock,
} from "lucide-react";
import { useAdmin } from "./AdminGate";
import axiosBase from "../../utils/axiosBase";

const NAV = [
  { to: "/admin", label: "Overview", icon: LayoutDashboard, end: true },
  { to: "/admin/members", label: "Members", icon: Users },
  { to: "/admin/posts", label: "Posts", icon: FileText },
  { to: "/admin/flagged", label: "Flagged", icon: Flag, count: "flaggedPosts" },
  { to: "/admin/reports", label: "Reports", icon: ShieldAlert, count: "pendingReports" },
  { to: "/admin/locations", label: "Locations", icon: MapPinOff },
  { to: "/admin/announcements", label: "Announcements", icon: Megaphone },
  { to: "/admin/notifications", label: "Direct notice", icon: Send },
  { to: "/admin/audit", label: "Audit log", icon: ScrollText, adminOnly: true },
  { to: "/admin/settings", label: "System", icon: Settings },
];

const initials = (n = "") => n.split(" ").map((p) => p[0]).filter(Boolean).slice(0, 2).join("").toUpperCase();

export default function AdminLayout() {
  const admin = useAdmin();
  const [open, setOpen] = useState(false);
  const [counts, setCounts] = useState({});
  const location = useLocation();

  useEffect(() => { setOpen(false); }, [location.pathname]);

  // Badge counts — refreshed on navigation and whenever a page reports a change.
  useEffect(() => {
    const load = () =>
      axiosBase.get("/api/admin/stats").then((r) => setCounts(r.data.totals || {})).catch(() => {});
    load();
    window.addEventListener("adminDataChanged", load);
    return () => window.removeEventListener("adminDataChanged", load);
  }, [location.pathname]);

  return (
    <div className="ad">
      <button className="ad-burger" onClick={() => setOpen(!open)} aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open}>
        {open ? <X size={20} /> : <Menu size={20} />}
      </button>
      {open && <div className="ad-scrim" onClick={() => setOpen(false)} />}

      <aside className={`ad-side${open ? " ad-side-open" : ""}`}>
        <div className="ad-brand">
          <span className="ad-mark">SC</span>
          <div>
            <div className="sc-display ad-brand-name">SpringsCircle</div>
            <div className="ad-brand-sub">Stewardship console</div>
          </div>
        </div>

        <nav className="ad-nav">
          {NAV.filter((n) => !n.adminOnly || admin?.role === "admin").map(({ to, label, icon: Icon, end, count }) => (
            <NavLink key={to} to={to} end={end} className={({ isActive }) => `ad-nav-link${isActive ? " active" : ""}`}>
              <Icon size={17} />
              <span>{label}</span>
              {count && counts[count] > 0 && <span className="ad-nav-count">{counts[count]}</span>}
            </NavLink>
          ))}
        </nav>

        <div className="ad-side-foot">
          <div className="ad-me">
            {admin?.profilePicUrl ? <img src={admin.profilePicUrl} alt="" /> : <span>{initials(admin?.name)}</span>}
            <div style={{ minWidth: 0 }}>
              <div className="ad-me-name">{admin?.name}</div>
              <div className="ad-me-role">{admin?.role}</div>
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <Link to="/" className="ad-back"><ArrowLeft size={14} /> Back to app</Link>
            <button type="button" className="ad-back" onClick={admin?.lock} title="End the admin session on this device">
              <Lock size={14} /> Lock console
            </button>
          </div>
        </div>
      </aside>

      <main className="ad-main">
        <Outlet />
      </main>
    </div>
  );
}
