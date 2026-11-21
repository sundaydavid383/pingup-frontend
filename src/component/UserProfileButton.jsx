import React from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import ProfileAvatar from "./shared/ProfileAvatar";

// Sidebar footer: who's signed in. Opens your profile.
const UserProfileButton = ({ isCollapsed = false, showTooltip, hideTooltip }) => {
  const { user } = useAuth();
  const navigate = useNavigate();
  if (!user) return null;

  const onEnter = (e) => {
    if (!isCollapsed || !showTooltip || !e.currentTarget) return;
    const r = e.currentTarget.getBoundingClientRect();
    showTooltip(user.name || "Your profile", r.right + 8, r.top + r.height / 2);
  };

  return (
    <button
      type="button"
      className="sb-me"
      onClick={() => navigate(`/profile/${user._id}`)}
      onMouseEnter={onEnter}
      onMouseLeave={() => hideTooltip?.()}
      aria-label={`Your profile, ${user.name || user.username}`}
    >
      <ProfileAvatar user={user} size={36} />
      {!isCollapsed && (
        <span className="sb-me-text">
          <span className="sb-me-name" style={{ display: "block" }}>{user.name}</span>
          <span className="sb-me-sub" style={{ display: "block" }}>@{user.username}</span>
        </span>
      )}
    </button>
  );
};

export default UserProfileButton;
