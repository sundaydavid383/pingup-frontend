import { Repeat2 } from "lucide-react";
import React from "react";
import { useNavigate } from "react-router-dom";
import ProfileAvatar from "./shared/ProfileAvatar";

export default function SharedBanner({ sharedBy }) {
  const navigate = useNavigate();
  if (!sharedBy) return null;

  const name = sharedBy?.username || sharedBy?.name || "Someone";
  const id   = sharedBy?._id;

  return (
    <div
      className="pc-reshare"
      onClick={(e) => { e.stopPropagation(); if (id) navigate(`/profile/${id}`); }}
    >
      <Repeat2 className="w-4 h-4 flex-shrink-0" />
      <ProfileAvatar user={sharedBy} size={20} ring={false} />
      <span className="truncate">
        <strong>@{name}</strong> shared this
      </span>
    </div>
  );
}
