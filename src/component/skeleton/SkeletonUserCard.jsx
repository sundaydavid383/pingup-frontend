// SkeletonUserCard.jsx
import React from "react";

export default function SkeletonUserCard() {
  return (
    <div className="p-5 w-full border border-[var(--pro-border)] rounded-xl bg-[var(--pro-surface)] animate-pulse flex flex-col justify-between min-h-[220px] overflow-hidden">

      {/* TOP SECTION */}
      <div className="flex flex-col md:flex-row gap-4 items-center md:items-start w-full">

        {/* Avatar */}
        <div className="flex-shrink-0 mx-auto md:mx-0">
          <div className="w-20 h-20 rounded-full bg-[var(--pro-hover)] shadow" />
        </div>

        {/* Text content */}
        <div className="flex-1 flex flex-col items-center md:items-start text-center md:text-left w-full">

          {/* Name */}
          <div className="h-4 bg-[var(--pro-hover)] rounded w-40 mb-2" />

          {/* Username */}
          <div className="h-3 bg-[var(--pro-hover)] rounded w-28 mb-3" />

          {/* Pills */}
          <div className="flex flex-wrap justify-center md:justify-start gap-2 mb-3 w-full">
            <div className="h-4 w-20 bg-[var(--pro-hover)] rounded-md" />
            <div className="h-4 w-24 bg-[var(--pro-hover)] rounded-md" />
          </div>

          {/* Bio */}
          <div className="w-full space-y-2">
            <div className="h-3 bg-[var(--pro-hover)] rounded w-full" />
            <div className="h-3 bg-[var(--pro-hover)] rounded w-4/5" />
          </div>
        </div>
      </div>

      {/* BOTTOM ACTIONS */}
      <div className="mt-4 pt-4 border-t border-gray-100 flex gap-2 w-full">
        <div className="flex-1 h-9 bg-[var(--pro-hover)] rounded-lg" />
        <div className="flex-1 h-9 bg-[var(--pro-hover)] rounded-lg" />
      </div>
    </div>
  );
}
