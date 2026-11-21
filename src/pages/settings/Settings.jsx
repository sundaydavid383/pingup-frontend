import React, { useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, User, Lock, Bell, Palette, IdCard, Sparkles, LifeBuoy, RefreshCw } from "lucide-react";
import AccountSettings from "./AccountSettings";
import PrivacySafety from "./PrivacySafety";
import NotificationSettings from "./NotificationSettings";
import Appearance from "./Appearance";
import PersonalInfo from "./PersonalInfo";
import ContentPreferences from "./ContentPreferences";
import HelpAbout from "./HelpAbout";
import { SettingsDataProvider, useSettingsData, SkeletonSection } from "./shared";
import { useAuth } from "../../context/AuthContext";
import "../../styles/settings.css";

const SECTIONS = [
  { id: "account", label: "Account", desc: "Password, email & devices", icon: User, component: AccountSettings },
  { id: "notifications", label: "Alerts", desc: "Push, calls & quiet hours", icon: Bell, component: NotificationSettings },
  { id: "privacy", label: "Privacy", desc: "Who can see & reach you", icon: Lock, component: PrivacySafety },
  { id: "appearance", label: "Appearance", desc: "Theme & text size", icon: Palette, component: Appearance },
  { id: "personal", label: "Personal", desc: "Birthday, gender, location", icon: IdCard, component: PersonalInfo },
  { id: "content", label: "Interests", desc: "Shape your feed", icon: Sparkles, component: ContentPreferences },
  { id: "help", label: "Help", desc: "Support & about", icon: LifeBuoy, component: HelpAbout },
];

const initials = (n = "") => n.split(" ").map((p) => p[0]).filter(Boolean).slice(0, 2).join("").toUpperCase();

function SettingsBody() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { user } = useAuth();
  const { data, error, reload } = useSettingsData();
  const active = SECTIONS.find((s) => s.id === params.get("tab")) || SECTIONS[0];
  const Active = active.component;

  useEffect(() => {
    document.querySelector(".st-main")?.scrollTo?.({ top: 0 });
  }, [active.id]);

  const go = (id) => setParams({ tab: id }, { replace: true });

  return (
    <div className="st">
      <aside className="st-nav" aria-label="Settings sections">
        <div className="st-nav-top">
          <button className="sc-icon-btn" onClick={() => navigate(-1)} aria-label="Back"><ArrowLeft size={16} /></button>
          <span className="sc-eyebrow">Settings</span>
        </div>

        <div className="st-profile">
          {user?.profilePicUrl ? (
            <img src={user.profilePicUrl} alt="" className="st-profile-img" />
          ) : (
            <div className="st-profile-img st-profile-fallback" style={{ background: user?.profilePicBackground }}>{initials(user?.name)}</div>
          )}
          <div style={{ minWidth: 0 }}>
            <div className="sc-display st-profile-name">{user?.name}</div>
            <div className="st-profile-handle">@{user?.username}</div>
          </div>
        </div>

        <nav className="st-tabs" role="tablist">
          {SECTIONS.map(({ id, label, desc, icon: Icon }) => (
            <button
              key={id}
              role="tab"
              aria-selected={active.id === id}
              className="st-tab"
              onClick={() => go(id)}
            >
              <span className="st-tab-icon"><Icon size={16} /></span>
              <span className="st-tab-text">
                <span className="st-tab-label">{label}</span>
                <span className="st-tab-desc">{desc}</span>
              </span>
            </button>
          ))}
        </nav>
      </aside>

      <main className="st-main" role="tabpanel" aria-label={active.label}>
        <div className="st-main-inner" key={active.id}>
          {error ? (
            <div className="sc-card" style={{ textAlign: "center", padding: 32 }}>
              <p className="sc-muted" style={{ margin: "0 0 14px" }}>{error}</p>
              <button className="sc-btn sc-btn-ghost" onClick={reload}><RefreshCw size={14} /> Try again</button>
            </div>
          ) : !data && active.id !== "help" ? (
            <SkeletonSection />
          ) : (
            <Active />
          )}
        </div>
      </main>
    </div>
  );
}

const Settings = () => (
  <SettingsDataProvider>
    <SettingsBody />
  </SettingsDataProvider>
);

export default Settings;
