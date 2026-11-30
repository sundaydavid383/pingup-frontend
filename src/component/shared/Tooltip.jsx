import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";

const Tooltip = ({ content, children, disabled = false }) => {
  const triggerRef = useRef(null);
  const tooltipId = useId();
  const [position, setPosition] = useState(null);

  const updatePosition = useCallback(() => {
    const bounds = triggerRef.current?.getBoundingClientRect();
    if (!bounds) return;
    const placement = bounds.top > 56 ? "above" : "below";
    setPosition({
      left: Math.max(12, Math.min(window.innerWidth - 12, bounds.left + bounds.width / 2)),
      top: placement === "above" ? bounds.top - 8 : bounds.bottom + 8,
      placement,
    });
  }, []);

  const show = useCallback(() => {
    if (!content) return;
    updatePosition();
  }, [content, updatePosition]);

  useEffect(() => {
    if (!position) return undefined;
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [position, updatePosition]);

  return (
    <>
      <span
        ref={triggerRef}
        className="app-tooltip-trigger"
        tabIndex={disabled ? 0 : undefined}
        aria-label={disabled ? String(content) : undefined}
        aria-describedby={position ? tooltipId : undefined}
        onPointerEnter={show}
        onPointerLeave={() => setPosition(null)}
        onFocusCapture={show}
        onBlurCapture={() => setPosition(null)}
        onClick={(event) => {
          if (!disabled) return;
          event.stopPropagation();
          show();
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") setPosition(null);
        }}
        style={{ display: "inline-flex" }}
      >
        {children}
      </span>
      {position && createPortal(
        <div
          id={tooltipId}
          role="tooltip"
          style={{
            position: "fixed",
            left: position.left,
            top: position.top,
            zIndex: 100000,
            maxWidth: "min(240px, calc(100vw - 24px))",
            padding: "7px 10px",
            color: "#fff",
            background: "#172033",
            borderRadius: 8,
            boxShadow: "0 6px 20px rgba(15, 23, 42, 0.24)",
            fontSize: 12,
            fontWeight: 500,
            lineHeight: 1.35,
            whiteSpace: "normal",
            pointerEvents: "none",
            transform: position.placement === "above"
              ? "translate(-50%, -100%)"
              : "translate(-50%, 0)",
          }}
        >
          {content}
        </div>,
        document.body
      )}
    </>
  );
};

export default Tooltip;
