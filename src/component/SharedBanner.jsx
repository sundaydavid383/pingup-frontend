import { Repeat2 } from "lucide-react";
import React from "react";
import { useNavigate } from "react-router-dom";

export default function SharedBanner({ sharedBy }) {
  const navigate = useNavigate();
  if (!sharedBy) return null;

  const name = sharedBy?.username || sharedBy?.name || "Someone";
  const pic  = sharedBy?.profilePicUrl;
  const bg   = sharedBy?.profilePicBackground || "#64748b";
  const id   = sharedBy?._id;

  return (
    <div
      className="pc-reshare"
      onClick={(e) => { e.stopPropagation(); if (id) navigate(`/profile/${id}`); }}
    >
      <Repeat2 className="w-4 h-4 flex-shrink-0" />
      {pic ? (
        <img src={pic} alt={name} className="w-5 h-5 rounded-full object-cover flex-shrink-0" />
      ) : (
        <div
          className="w-5 h-5 rounded-full flex-shrink-0 flex items-center justify-center text-white text-[10px] font-semibold"
          style={{ background: bg }}
        >
          {name.charAt(0).toUpperCase()}
        </div>
      )}
      <span className="truncate">
        <strong>@{name}</strong> shared this
      </span>
    </div>
  );
}
