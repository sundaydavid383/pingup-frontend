// SkeletonUserCard.jsx — mirrors the .pc2 person card (styles/pro.css) so the
// grid does not reflow when the real cards arrive.
import React from "react";

const Bar = ({ w, h = 12, r = 6, style }) => (
  <div
    style={{
      width: w, height: h, borderRadius: r,
      background: "var(--pro-hover)", ...style,
    }}
  />
);

export default function SkeletonUserCard() {
  return (
    <div
      className="animate-pulse"
      aria-hidden="true"
      style={{
        display: "flex", flexDirection: "column",
        padding: "20px 18px 18px",
        minHeight: 248,
        background: "var(--pro-surface)",
        border: "1px solid var(--pro-border)",
        borderRadius: 16,
        boxShadow: "var(--pro-shadow)",
        overflow: "hidden",
      }}
    >
      {/* identity */}
      <div style={{ display: "flex", gap: 13, alignItems: "center" }}>
        <div
          style={{
            width: 60, height: 60, borderRadius: "50%", flexShrink: 0,
            background: "var(--pro-hover)",
            boxShadow: "0 0 0 2px var(--pro-surface) inset",
          }}
        />
        <div style={{ flex: 1, minWidth: 0 }}>
          <Bar w="62%" h={14} />
          <Bar w="42%" h={10} style={{ marginTop: 8 }} />
        </div>
      </div>

      {/* bio */}
      <div style={{ marginTop: 16 }}>
        <Bar w="100%" h={10} />
        <Bar w="78%" h={10} style={{ marginTop: 8 }} />
      </div>

      {/* chips */}
      <div style={{ marginTop: 15, display: "flex", gap: 6 }}>
        <Bar w={86} h={23} r={7} />
        <Bar w={66} h={23} r={7} />
      </div>

      {/* footer stat */}
      <div
        style={{
          marginTop: "auto", paddingTop: 13,
          borderTop: "1px solid var(--pro-border)",
        }}
      >
        <Bar w={96} h={11} />
      </div>

      {/* actions */}
      <div style={{ marginTop: 12, display: "flex", gap: 8 }}>
        <Bar w="100%" h={38} r={10} style={{ flex: 1 }} />
        <Bar w="100%" h={38} r={10} style={{ flex: 1 }} />
      </div>
    </div>
  );
}
