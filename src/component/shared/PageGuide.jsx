import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, ArrowRight, BookOpen, LifeBuoy, X } from "lucide-react";
import { useLocation } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { useSupportChat } from "../../context/SupportChatContext";
import { useScripture } from "../../context/ScriptureContext";
import { useExclusiveOverlay } from "../../context/OverlayContext";
import { resolvePageGuide } from "../../data/pageGuides";
import { hasSeenGuideLocally, loadSeenGuides, markGuideSeen } from "../../utils/pageGuideSeen";

// What each guide step highlights, keyed by the step's label in
// data/pageGuides.js (never by position — positional lists drifted and
// pointed steps at their neighbours' elements). Each entry lists selectors
// to try in order; the first one visible on screen wins.
const TARGET_SELECTORS = {
  home: {
    "Stories": [
      "[data-guide-target=\"home-stories\"]"
    ],
    "Feed posts": [
      ".page-container .space-y-4"
    ],
    "Create post": [
      ".page-container .feed-composer",
      ".sb-cta a[href=\"/create-post\"]"
    ],
    "Post actions": [
      ".page-container .pc-actions",
      ".page-container .pc-root"
    ]
  },
  discover: {
    "Search": [
      ".dv-search"
    ],
    "Suggested for you": [
      ".dv-meta"
    ],
    "Connect": [
      ".dv-grid"
    ]
  },
  connections: {
    "Connection lists": [
      ".conn-stats[role='tablist']"
    ],
    "Search": [
      ".conn-panel-head"
    ],
    "Request actions": [
      ".conn-actions",
      ".conn-panel-head"
    ]
  },
  messages: {
    "Chats & Groups": [
      ".mx-tabs"
    ],
    "Search": [
      ".mx-search"
    ],
    "Conversation": [
      ".mx-list"
    ],
    "New group": [
      ".mx-list-col header .pro-btn"
    ]
  },
  chat: {
    "Message composer": [
      "[data-guide-target=\"chat-composer\"]"
    ],
    "Call buttons": [
      "[data-guide-target=\"chat-call-controls\"]"
    ],
    "More options": [
      "[data-guide-target=\"chat-more-options\"]"
    ]
  },
  notifications: {
    "Categories": [
      ".gn-tabs"
    ],
    "Unread updates": [
      ".gn-list"
    ]
  },
  profile: {
    "Profile header": [
      ".profile-main-content .pf"
    ],
    "Posts": [
      "#pf-tabs"
    ],
    "About, media & connections": [
      ".pf-panel"
    ],
    "Privacy & safety": [
      ".profile-main-content .pf"
    ]
  },
  "create-post": {
    "Audience": [
      ".cp-visibility-row"
    ],
    "Post text": [
      ".cp-composer"
    ],
    "Media tools": [
      ".cp-tools"
    ],
    "Publish": [
      ".cp-publish-btn"
    ]
  },
  post: {
    "Post details": [
      ".sp-card"
    ],
    "Post actions": [
      ".sp-card .pc-actions"
    ]
  },
  group: {
    "Group messages": [
      ".gc-list"
    ],
    "Meeting": [
      ".gc-callbar",
      ".gc-actions"
    ],
    "Back": [
      ".gc-head button[aria-label=\"Back\"]"
    ]
  },
  "group-invite": {
    "Group details": [
      ".gj-card"
    ],
    "Join group": [
      ".gj-actions .pro-btn-primary"
    ]
  },
  bible: {
    "Book & chapter": [
      ".br-picker"
    ],
    "Search": [
      ".br-tools button[title=\"Search\"]"
    ],
    "Reading controls": [
      ".br-text",
      ".br-chapter-nav"
    ]
  },
  scriptures: {
    "Search scripture": [
      ".sa-search"
    ],
    "Example searches": [
      ".sa-try"
    ],
    "Reading controls": [
      ".sa-results",
      ".sa-autoread"
    ]
  },
  "settings-account": {
    "Settings sections": [
      ".st-tabs"
    ],
    "Password": [
      ".st-main-inner > .st-section:nth-of-type(1)"
    ],
    "Email address": [
      ".st-main-inner > .st-section:nth-of-type(2)"
    ],
    "Signed-in devices": [
      ".st-main-inner > .st-section:nth-of-type(3)"
    ],
    "Deactivate or delete": [
      ".st-main-inner > .st-section:nth-of-type(4)"
    ]
  },
  "settings-notifications": {
    "Settings sections": [
      ".st-tabs"
    ],
    "This device": [
      ".st-device"
    ],
    "Delivery methods": [
      ".st-main-inner > .st-section:nth-of-type(1)"
    ],
    "Alert categories": [
      ".st-main-inner > .st-section:nth-of-type(2)"
    ],
    "Do Not Disturb": [
      ".st-main-inner > .st-section:nth-of-type(3)"
    ]
  },
  "settings-privacy": {
    "Settings sections": [
      ".st-tabs"
    ],
    "Profile & posts": [
      ".st-main-inner > .st-section:nth-of-type(1) .sc-row:nth-of-type(1)"
    ],
    "Stories": [
      ".st-main-inner > .st-section:nth-of-type(1) .sc-row:nth-of-type(2)"
    ],
    "Messages & comments": [
      ".st-main-inner > .st-section:nth-of-type(1) .sc-row:nth-of-type(3)"
    ],
    "Activity & details": [
      ".st-main-inner > .st-section:nth-of-type(2)"
    ]
  },
  "settings-appearance": {
    "Settings sections": [
      ".st-tabs"
    ],
    "Accent theme": [
      ".st-swatches"
    ],
    "Text size": [
      ".st-main-inner > .st-section:nth-of-type(2)"
    ]
  },
  "settings-personal": {
    "Settings sections": [
      ".st-tabs"
    ],
    "Birthday, gender & location": [
      ".st-main-inner > .st-section:nth-of-type(1)"
    ],
    "Download a copy": [
      ".st-main-inner > .st-section:nth-of-type(2)"
    ]
  },
  "settings-content": {
    "Settings sections": [
      ".st-tabs"
    ],
    "Interest choices": [
      ".st-chips"
    ]
  },
  "settings-help": {
    "Settings sections": [
      ".st-tabs"
    ],
    "Chat with support": [
      ".st-main-inner > .st-section:nth-of-type(1) .st-link-row:nth-of-type(1)"
    ],
    "Community guidelines": [
      ".st-main-inner > .st-section:nth-of-type(1) .st-link-row:nth-of-type(2)"
    ],
    "About SpringsCircle": [
      ".st-main-inner > .st-section:nth-of-type(1) .st-link-row:nth-of-type(3)",
      ".st-main-inner > .st-section:nth-of-type(2)"
    ]
  },
  "admin-overview": {
    "Community stats": [
      ".ad-grid-stats"
    ],
    "Review queues": [
      ".ad-grid-2 ~ .ad-grid-2"
    ],
    "Activity charts": [
      ".ad-grid-2"
    ]
  },
  "admin-members": {
    "Search & filters": [
      ".ad-toolbar"
    ],
    "Member details": [
      ".ad-table-wrap"
    ],
    "Account actions": [
      ".ad-drawer",
      ".ad-table-wrap"
    ]
  },
  "admin-posts": {
    "Search & sort": [
      ".ad-toolbar"
    ],
    "Content lists": [
      ".ad-tabs"
    ],
    "Moderation actions": [
      ".ad-post-actions",
      ".ad-table-wrap"
    ]
  },
  "admin-flagged": {
    "Reported posts": [
      ".ad-panel"
    ],
    "Moderation decision": [
      ".ad-post-actions",
      ".ad-panel"
    ]
  },
  "admin-reports": {
    "Report type": [
      ".ad-toolbar"
    ],
    "Review & resolve": [
      ".ad-post-actions",
      ".ad-panel"
    ]
  },
  "admin-locations": {
    "Add a block": [
      ".ad-panel"
    ],
    "Where members are": [
      ".ad-grid"
    ],
    "Active and past blocks": [
      ".ad-panel-flush"
    ]
  },
  "admin-announcements": {
    "Audience": [
      ".ad-panel form > .ad-field:nth-of-type(1)"
    ],
    "Message & destination": [
      ".ad-panel form"
    ],
    "Delivery": [
      ".ad-panel form > div.ad-field"
    ],
    "Sent announcements": [
      ".ad-panel-flush"
    ]
  },
  "admin-direct-notice": {
    "Choose a member": [
      ".ad-panel form > .ad-field:nth-of-type(1)"
    ],
    "Compose & send": [
      ".ad-panel form"
    ],
    "Recently sent": [
      ".ad-panel-flush"
    ]
  },
  "admin-audit": {
    "Recorded actions": [
      ".ad-table-wrap",
      ".ad-panel"
    ]
  },
  "admin-settings": {
    "Live": [
      ".ad-grid-2 > .ad-panel:nth-of-type(1)"
    ],
    "Delivery": [
      ".ad-grid-2 > .ad-panel:nth-of-type(2)"
    ],
    "Your access": [
      ".ad-grid-2 > .ad-panel:nth-of-type(3)"
    ]
  }
};


const getPageRoot = () =>
  document.querySelector('.ka-frame:not([aria-hidden="true"])') ||
  document.querySelector(".ad-main") ||
  document.querySelector("main");

const findTarget = (guideId, stepIndex, label) => {
  const root = getPageRoot();
  for (const selector of TARGET_SELECTORS[guideId]?.[label] || []) {
    const target = root?.querySelector(selector) || document.querySelector(selector);
    if (target?.getBoundingClientRect().width) return target;
  }

  if (root && label) {
    const normalize = (value) => value.replace(/\s+/g, " ").trim().toLowerCase();
    const wanted = normalize(label);
    const candidates = Array.from(root.querySelectorAll(
      "h1, h2, h3, label, button, a, [role='tab'], .sc-row-label, .ad-panel-title, .ad-stat-label"
    ));
    const match = candidates.find((element) => normalize(element.textContent || "") === wanted);
    if (match) {
      return match.closest(".sc-row, .ad-panel, .ad-stat, article, section") || match;
    }
  }

  if (guideId === "chat") return null;

  const heading = root?.querySelector("h1");
  return heading?.closest("header, section, .ad-head, .cp-head, .sp-bar") || heading || root;
};

const getFallbackPanelPosition = (panel, viewportWidth, viewportHeight) => {
  const margin = 12;
  const width = Math.min(420, viewportWidth - margin * 2);
  const maxHeight = Math.min(
    viewportHeight - margin * 2,
    viewportWidth < 720 ? 380 : viewportHeight,
    viewportWidth < 720 ? viewportHeight * 0.42 : viewportHeight
  );
  const height = Math.min(panel?.height || maxHeight, maxHeight);
  return {
    top: Math.max(margin, (viewportHeight - height) / 2),
    left: (viewportWidth - width) / 2,
    width,
    maxHeight,
  };
};

const getPanelPosition = (target, panel, viewportWidth, viewportHeight) => {
  const margin = 12;
  const gap = 12;
  const panelWidth = Math.min(420, viewportWidth - margin * 2);
  const minPanelHeight = Math.min(160, viewportHeight - margin * 2);
  const candidates = [];
  const addVerticalPosition = (top, availableHeight, priority) => {
    if (availableHeight < minPanelHeight) return;
    candidates.push({
      top,
      left: (viewportWidth - panelWidth) / 2,
      width: panelWidth,
      maxHeight: availableHeight,
      priority,
    });
  };

  addVerticalPosition(margin, target.top - gap - margin, 1);
  addVerticalPosition(target.bottom + gap, viewportHeight - margin - target.bottom - gap, 2);

  if (viewportWidth >= 720) {
    const sidePositions = [
      { left: target.right + gap, width: viewportWidth - margin - target.right - gap, priority: 3 },
      { left: margin, width: target.left - gap - margin, priority: 4 },
    ];
    sidePositions.forEach(({ left, width, priority }) => {
      if (width < Math.min(280, panelWidth)) return;
      const availableWidth = Math.min(panelWidth, width);
      const panelHeight = Math.min(panel.height, viewportHeight - margin * 2);
      const top = Math.max(
        margin,
        Math.min(
          target.top + target.height / 2 - panelHeight / 2,
          viewportHeight - panelHeight - margin
        )
      );
      candidates.push({
        top,
        left,
        width: availableWidth,
        maxHeight: viewportHeight - margin * 2,
        priority,
      });
    });
  }

  candidates.sort((first, second) => {
    const firstFits = first.maxHeight >= panel.height;
    const secondFits = second.maxHeight >= panel.height;
    if (firstFits !== secondFits) return firstFits ? -1 : 1;
    if (first.priority !== second.priority) return second.priority - first.priority;
    return second.maxHeight - first.maxHeight;
  });

  const position = candidates[0];
  if (position) return position;

  return getFallbackPanelPosition(panel, viewportWidth, viewportHeight);
};

const getBackdropPanels = (rect, viewportWidth, viewportHeight) => {
  const pad = 8;
  const top = Math.max(0, rect.top - pad);
  const left = Math.max(0, rect.left - pad);
  const right = Math.min(viewportWidth, rect.right + pad);
  const bottom = Math.min(viewportHeight, rect.bottom + pad);
  return [
    { top: 0, left: 0, width: viewportWidth, height: top },
    { top, left: 0, width: left, height: bottom - top },
    { top, left: right, width: viewportWidth - right, height: bottom - top },
    { top: bottom, left: 0, width: viewportWidth, height: viewportHeight - bottom },
  ];
};

export default function PageGuide() {
  const { pathname, search } = useLocation();
  const { user } = useAuth();
  const { setSupportOpen } = useSupportChat();
  const { setGuidanceModalOpen } = useScripture();
  const guide = resolvePageGuide(pathname, search);
  const isAuthenticated = Boolean(user);
  const [open, setOpen] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [spotlight, setSpotlight] = useState(null);
  const [panelPosition, setPanelPosition] = useState(null);
  const panelRef = useRef(null);
  const targetRef = useRef(null);
  const processedViewRef = useRef(null);
  const guideUserId = user?._id || user?.id || user?.email || "account";
  const guideKey = `${pathname}${pathname === "/settings" ? search : ""}`;
  const viewId = `${guide?.id || ""}:${guideKey}:${guideUserId}`;
  const guideId = guide?.id;
  const steps = guide?.contents || [];
  const step = steps[stepIndex];
  const stepLabel = step?.label;
  const wantsGuide = Boolean(open && isAuthenticated && guide && step && steps.length);

  /* The guide is a dialog: it takes the screen from the scripture sheet or
     the support drawer rather than appearing on top of them, and it yields to
     a call. */
  const shouldShowGuide = useExclusiveOverlay(
    "page-guide",
    wantsGuide,
    () => setOpen(false),
    "dialog"
  );

  useLayoutEffect(() => {
    setGuidanceModalOpen("page-guide", shouldShowGuide);
  }, [setGuidanceModalOpen, shouldShowGuide]);

  useEffect(() => () => setGuidanceModalOpen("page-guide", false), [setGuidanceModalOpen]);

  useLayoutEffect(() => {
    if (processedViewRef.current === viewId) return;
    processedViewRef.current = viewId;
    setStepIndex(0);
    setSpotlight(null);
    setPanelPosition(null);
    targetRef.current = null;

    setOpen(false);

    if (!isAuthenticated || !guideId) return undefined;

    /* Each guide is shown to an account once, for life. The record lives on
       the account, so a new device replays nothing; this device's mirror is
       only consulted first to answer the common case without a flash. */
    if (hasSeenGuideLocally(guideUserId, guideId)) return undefined;

    let cancelled = false;
    loadSeenGuides(guideUserId).then((seen) => {
      // The user may have navigated on while we were asking.
      if (cancelled || processedViewRef.current !== viewId) return;
      if (seen.has(guideId)) return;
      setOpen(true);
      markGuideSeen(guideUserId, guideId);
    });

    return () => { cancelled = true; };
  }, [viewId, isAuthenticated, guideId, guideUserId]);

  useEffect(() => {
    if (!open || !isAuthenticated || !guideId || !stepLabel) return undefined;

    let frameId;
    const target = findTarget(guideId, stepIndex, stepLabel);
    targetRef.current = target;
    target?.scrollIntoView?.({
      behavior: "smooth",
      block: window.innerWidth < 720 ? "start" : "center",
      inline: "nearest",
    });
    setPanelPosition(null);

    const updatePosition = () => {
      const bounds = targetRef.current?.getBoundingClientRect();
      if (!bounds || !bounds.width || !bounds.height) {
        setSpotlight(null);
        setPanelPosition(
          getFallbackPanelPosition(panelRef.current?.getBoundingClientRect(), window.innerWidth, window.innerHeight)
        );
        return;
      }

      const rect = {
        top: Math.max(0, bounds.top),
        left: Math.max(0, bounds.left),
        right: Math.min(window.innerWidth, bounds.right),
        bottom: Math.min(window.innerHeight, bounds.bottom),
        width: bounds.width,
        height: bounds.height,
      };
      setSpotlight(rect);

      const panel = panelRef.current?.getBoundingClientRect();
      if (panel) {
        setPanelPosition(getPanelPosition(rect, panel, window.innerWidth, window.innerHeight));
      }
    };

    const scheduleUpdate = () => {
      cancelAnimationFrame(frameId);
      frameId = requestAnimationFrame(updatePosition);
    };

    const timer = window.setTimeout(scheduleUpdate, 220);
    window.addEventListener("resize", scheduleUpdate);
    window.addEventListener("scroll", scheduleUpdate, true);

    return () => {
      window.clearTimeout(timer);
      cancelAnimationFrame(frameId);
      window.removeEventListener("resize", scheduleUpdate);
      window.removeEventListener("scroll", scheduleUpdate, true);
    };
  }, [open, isAuthenticated, guideId, stepIndex, stepLabel, viewId]);

  useEffect(() => {
    if (!open) return undefined;
    const focusTimer = window.setTimeout(() => panelRef.current?.querySelector("button")?.focus(), 0);
    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        setOpen(false);
        return;
      }
      if (event.key !== "Tab") return;
      const buttons = panelRef.current?.querySelectorAll("button:not(:disabled)");
      if (!buttons?.length) return;
      const first = buttons[0];
      const last = buttons[buttons.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  if (!shouldShowGuide) return null;

  const closeGuide = () => setOpen(false);
  const askSupport = () => {
    setOpen(false);
    setSupportOpen(true);
  };
  const backdrop = spotlight
    ? getBackdropPanels(spotlight, window.innerWidth, window.innerHeight)
    : [{ top: 0, left: 0, width: window.innerWidth, height: window.innerHeight }];
  const panelStyle = panelPosition
    ? {
        top: panelPosition.top,
        left: panelPosition.left,
        width: panelPosition.width,
        maxHeight: panelPosition.maxHeight,
      }
    : window.innerWidth < 720
      ? {
          bottom: "max(12px, env(safe-area-inset-bottom))",
          left: 12,
          width: "calc(100vw - 24px)",
          maxHeight: "min(42dvh, 380px)",
        }
      : { top: "50%", left: "50%", width: "min(420px, calc(100vw - 32px))", transform: "translate(-50%, -50%)" };
  const targetRadius = targetRef.current
    ? window.getComputedStyle(targetRef.current).borderRadius
    : "12px";

  return createPortal(
    <div data-page-guide-root>
      <style>{`
        @keyframes pg-enter { from { opacity: 0; translate: 0 6px; } to { opacity: 1; translate: 0 0; } }
        .pg-dialog { animation: pg-enter .22s ease-out; }
        .pg-dialog::-webkit-scrollbar { width: 5px; }
        .pg-dialog::-webkit-scrollbar-thumb { background: var(--primary-color); border-radius: 8px; }
        .pg-dialog { overscroll-behavior: contain; }
        .pg-footer {
          position: sticky;
          bottom: 0;
          flex-wrap: wrap;
          background: var(--pro-surface, var(--form-bg));
        }
        .pg-actions { margin-left: auto; }
        @media (max-width: 719px) {
          .pg-dialog { padding: 16px !important; }
          .pg-footer { align-items: stretch !important; flex-direction: column !important; gap: 10px !important; }
          .pg-actions { justify-content: flex-end; }
        }
        @media (max-height: 500px) {
          .pg-dialog { padding: 14px !important; }
        }
        @media (prefers-reduced-motion: reduce) { .pg-dialog { animation: none; } }
      `}</style>

      {backdrop.map((panel, index) => panel.width > 0 && panel.height > 0 && (
        <div
          key={index}
          aria-hidden="true"
          onWheel={(event) => event.preventDefault()}
          style={{
            position: "fixed",
            zIndex: 1450,
            top: panel.top,
            left: panel.left,
            width: panel.width,
            height: panel.height,
            background: "rgba(5, 9, 18, 0.48)",
            backdropFilter: "blur(1px)",
            pointerEvents: "auto",
          }}
        />
      ))}

      {spotlight && (
        <div
          aria-hidden="true"
          onWheel={(event) => event.preventDefault()}
          style={{
            position: "fixed",
            zIndex: 1451,
            top: spotlight.top - 8,
            left: spotlight.left - 8,
            width: spotlight.width + 16,
            height: spotlight.height + 16,
            border: "1px solid var(--primary-color)",
            borderRadius: targetRadius,
            boxShadow: "0 0 0 2px var(--pro-surface, var(--form-bg)), 0 0 0 4px var(--primary-color), 0 8px 32px color-mix(in srgb, var(--primary-color) 45%, transparent)",
            pointerEvents: "auto",
          }}
        />
      )}

      <section
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="pg-title"
        aria-describedby="pg-description"
        className="pg-dialog"
        style={{
          position: "fixed",
          zIndex: 1452,
          ...panelStyle,
          maxHeight: panelPosition?.maxHeight || (
            window.innerWidth < 720 ? "min(42dvh, 380px)" : "calc(100dvh - 32px)"
          ),
          overflowY: "auto",
          visibility: panelPosition ? "visible" : "hidden",
          boxSizing: "border-box",
          padding: 22,
          border: "1px solid var(--pro-border, var(--input-border))",
          borderTop: "3px solid var(--primary-color)",
          borderRadius: 16,
          background: "var(--pro-surface, var(--form-bg))",
          color: "var(--pro-text, var(--text-main))",
          boxShadow: "0 24px 70px rgba(0,0,0,.42)",
        }}
      >
        <header style={{ display: "flex", alignItems: "flex-start", gap: 12 }}>
          <div style={{
            display: "grid",
            placeItems: "center",
            width: 36,
            height: 36,
            flexShrink: 0,
            borderRadius: 10,
            background: "color-mix(in srgb, var(--primary-color) 12%, var(--pro-surface, var(--form-bg)))",
            color: "var(--primary-color)",
          }}>
            <BookOpen size={18} />
          </div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{
              color: "var(--primary-color)",
              fontSize: 10,
              fontWeight: 700,
              letterSpacing: ".14em",
              textTransform: "uppercase",
            }}>
              SpringsCircle · Page guide
            </div>
            <h2 id="pg-title" style={{ margin: "4px 0 0", fontSize: 17, lineHeight: 1.3, fontWeight: 700 }}>
              {guide.title}
            </h2>
          </div>
          <button type="button" onClick={closeGuide} aria-label="Close guide" style={iconButtonStyle}>
            <X size={17} />
          </button>
        </header>

        <div style={{ display: "flex", gap: 5, marginTop: 18 }} aria-label={`Step ${stepIndex + 1} of ${steps.length}`}>
          {steps.map((item, index) => (
            <span
              key={item.label}
              style={{
                display: "block",
                height: 3,
                flex: 1,
                borderRadius: 3,
                background: index <= stepIndex ? "var(--primary-color)" : "var(--pro-border, var(--input-border))",
                opacity: index <= stepIndex ? 1 : .55,
              }}
            />
          ))}
        </div>

        <div aria-live="polite" style={{ marginTop: 18 }}>
          <div style={{ color: "var(--pro-text-2, var(--text-secondary))", fontSize: 11, fontWeight: 600, letterSpacing: ".04em" }}>
            {String(stepIndex + 1).padStart(2, "0")} / {String(steps.length).padStart(2, "0")}
          </div>
          <h3 style={{ margin: "5px 0 0", fontSize: 15, fontWeight: 700 }}>{step.label}</h3>
          <p id="pg-description" style={{
            margin: "7px 0 0",
            color: "var(--pro-text-2, var(--text-secondary))",
            fontSize: 13,
            lineHeight: 1.6,
          }}>
            {step.description}
          </p>
        </div>

        <footer style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          marginTop: 20,
          paddingTop: 15,
          borderTop: "1px solid var(--pro-border, var(--input-border))",
        }} className="pg-footer">
          <button type="button" onClick={askSupport} style={textButtonStyle}>
            <LifeBuoy size={14} /> Ask support
          </button>
          <div className="pg-actions" style={{ display: "flex", gap: 8 }}>
            {stepIndex > 0 && (
              <button type="button" onClick={() => setStepIndex((index) => index - 1)} style={secondaryButtonStyle}>
                <ArrowLeft size={14} /> Back
              </button>
            )}
            {stepIndex < steps.length - 1 ? (
              <button type="button" onClick={() => setStepIndex((index) => index + 1)} style={primaryButtonStyle}>
                Next <ArrowRight size={14} />
              </button>
            ) : (
              <button type="button" onClick={closeGuide} style={primaryButtonStyle}>Finish</button>
            )}
          </div>
        </footer>
      </section>
    </div>,
    document.body
  );
}

const iconButtonStyle = {
  display: "grid",
  placeItems: "center",
  width: 32,
  height: 32,
  flexShrink: 0,
  border: "1px solid var(--pro-border, var(--input-border))",
  borderRadius: 9,
  background: "transparent",
  color: "var(--pro-text-2, var(--text-secondary))",
  cursor: "pointer",
};

const textButtonStyle = {
  display: "inline-flex",
  alignItems: "center",
  gap: 6,
  padding: 0,
  border: 0,
  background: "transparent",
  color: "var(--pro-text-2, var(--text-secondary))",
  fontSize: 12,
  fontWeight: 600,
  cursor: "pointer",
};

const secondaryButtonStyle = {
  display: "inline-flex",
  alignItems: "center",
  gap: 5,
  minHeight: 36,
  padding: "0 12px",
  border: "1px solid var(--pro-border, var(--input-border))",
  borderRadius: 9,
  background: "var(--pro-surface-2, var(--form-bg))",
  color: "var(--pro-text, var(--text-main))",
  fontSize: 12,
  fontWeight: 600,
  cursor: "pointer",
};

const primaryButtonStyle = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 6,
  minHeight: 36,
  padding: "0 14px",
  border: "1px solid var(--primary-color)",
  borderRadius: 9,
  background: "var(--primary-color)",
  color: "#fff",
  fontSize: 12,
  fontWeight: 700,
  cursor: "pointer",
};
