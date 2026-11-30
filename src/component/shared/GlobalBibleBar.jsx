import { useCallback, useEffect, useRef, useState } from "react";
import { BookOpen, Grip, Maximize2, Mic, X } from "lucide-react";
import { useLocation } from "react-router-dom";
import { useScripture } from "../../context/ScriptureContext";
import { useExclusiveOverlay } from "../../context/OverlayContext";
import "./globalbiblebar.css";

const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

export default function GlobalBibleBar({ enabled = true }) {
  const location = useLocation();
  const {
    activeBibleTool,
    closeBibleTool,
    expandBibleTool,
    toggleBibleMic,
    isGuidanceModalOpen,
    voiceNoteModalOpen,
  } = useScripture();
  const barRef = useRef(null);
  const interactionRef = useRef(null);
  const [geometry, setGeometry] = useState(null);

  useEffect(() => {
    if (!enabled) closeBibleTool();
  }, [enabled, closeBibleTool]);

  // On the Bible or Scripture page the real thing is already on screen, so the
  // floating bar would just be a duplicate of it.
  const onBiblePage =
    location.pathname.startsWith("/bible") || location.pathname.startsWith("/scriptures");

  /* The bar shares the corner with the mini video and voice-note players, so
     it claims the same lane: whichever started last is the one you see. */
  const visible = useExclusiveOverlay(
    "bible-bar",
    Boolean(enabled && activeBibleTool && !onBiblePage && !isGuidanceModalOpen && !voiceNoteModalOpen),
    closeBibleTool,
    "dock"
  );

  const getBounds = useCallback(() => {
    const rect = barRef.current?.getBoundingClientRect();
    return rect
      ? { x: rect.left, y: rect.top, width: rect.width, height: rect.height }
      : null;
  }, []);

  const startInteraction = useCallback((type, event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const bounds = getBounds();
    if (!bounds) return;

    interactionRef.current = {
      type,
      pointerId: event.pointerId,
      pointerX: event.clientX,
      pointerY: event.clientY,
      bounds,
    };
    setGeometry(bounds);
    event.currentTarget.setPointerCapture?.(event.pointerId);
  }, [getBounds]);

  const moveInteraction = useCallback((event) => {
    const interaction = interactionRef.current;
    if (!interaction || interaction.pointerId !== event.pointerId) return;

    const { bounds, pointerX, pointerY, type } = interaction;
    const dx = event.clientX - pointerX;
    const dy = event.clientY - pointerY;
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;

    if (type === "move") {
      setGeometry({
        ...bounds,
        x: clamp(bounds.x + dx, 8, Math.max(8, viewportWidth - bounds.width - 8)),
        y: clamp(bounds.y + dy, 8, Math.max(8, viewportHeight - bounds.height - 8)),
      });
      return;
    }

    const availableWidth = Math.max(220, viewportWidth - bounds.x - 8);
    const availableHeight = Math.max(140, viewportHeight - bounds.y - 8);
    const minWidth = Math.min(340, availableWidth);
    const maxWidth = Math.min(900, availableWidth);
    const minHeight = Math.min(160, availableHeight);
    const maxHeight = Math.min(viewportHeight * 0.78, availableHeight);

    setGeometry({
      ...bounds,
      width: clamp(bounds.width + dx, minWidth, Math.max(minWidth, maxWidth)),
      height: clamp(bounds.height + dy, minHeight, Math.max(minHeight, maxHeight)),
    });
  }, []);

  const endInteraction = useCallback((event) => {
    if (interactionRef.current?.pointerId === event.pointerId) {
      interactionRef.current = null;
    }
  }, []);

  const nudgeGeometry = useCallback((type, event) => {
    const directions = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    const direction = directions[event.key];
    if (!direction) return;
    event.preventDefault();
    const step = event.shiftKey ? 32 : 12;
    const measuredBounds = getBounds();

    setGeometry((current) => {
      const bounds = current || measuredBounds;
      if (!bounds) return current;
      const [xDirection, yDirection] = direction;
      if (type === "move") {
        return {
          ...bounds,
          x: clamp(bounds.x + xDirection * step, 8, Math.max(8, window.innerWidth - bounds.width - 8)),
          y: clamp(bounds.y + yDirection * step, 8, Math.max(8, window.innerHeight - bounds.height - 8)),
        };
      }

      const availableWidth = Math.max(220, window.innerWidth - bounds.x - 8);
      const availableHeight = Math.max(140, window.innerHeight - bounds.y - 8);
      const minWidth = Math.min(340, availableWidth);
      const maxWidth = Math.max(minWidth, Math.min(900, availableWidth));
      const minHeight = Math.min(160, availableHeight);
      const maxHeight = Math.max(minHeight, Math.min(window.innerHeight * 0.78, availableHeight));
      return {
        ...bounds,
        width: clamp(bounds.width + xDirection * step, minWidth, maxWidth),
        height: clamp(bounds.height + yDirection * step, minHeight, maxHeight),
      };
    });
  }, [getBounds]);

  useEffect(() => {
    const keepOnScreen = () => {
      setGeometry((current) => {
        if (!current) return current;
        const width = Math.min(current.width, Math.max(220, window.innerWidth - 16));
        const height = Math.min(current.height, Math.max(140, window.innerHeight - 16));
        return {
          x: clamp(current.x, 8, Math.max(8, window.innerWidth - width - 8)),
          y: clamp(current.y, 8, Math.max(8, window.innerHeight - height - 8)),
          width,
          height,
        };
      });
    };
    window.addEventListener("resize", keepOnScreen);
    return () => window.removeEventListener("resize", keepOnScreen);
  }, []);

  if (!visible) return null;

  const isVoice = activeBibleTool.tool === "voice";
  const micLabel = isVoice
    ? activeBibleTool.isSpeaking ? "Stop reading and listen"
      : activeBibleTool.voiceSession ? "Turn off voice search" : "Start voice search"
    : "Open Voice Bible";
  const status = isVoice
    ? activeBibleTool.isSpeaking ? "Reading aloud"
      : activeBibleTool.isListening ? "Listening"
        : activeBibleTool.voiceStage === "searching" ? "Searching scripture"
          : activeBibleTool.voiceSession ? "Hands-free session" : "Voice Bible ready"
    : activeBibleTool.isSpeaking ? "Reading aloud" : "Bible Reader";

  const barStyle = geometry
    ? {
        left: `${geometry.x}px`,
        top: `${geometry.y}px`,
        width: `${geometry.width}px`,
        height: `${geometry.height}px`,
        bottom: "auto",
        transform: "none",
      }
    : undefined;

  return (
    <aside
      ref={barRef}
      className={`bible-context-bar${geometry ? " is-positioned" : ""}${isVoice ? " is-voice" : " is-reader"}`}
      style={barStyle}
      aria-label={isVoice ? "Voice Bible mini-player" : "Bible Reader mini-player"}
      onPointerMove={moveInteraction}
      onPointerUp={endInteraction}
      onPointerCancel={endInteraction}
    >
      <div className="bible-context-top">
        <button
          type="button"
          className="bible-context-drag"
          onPointerDown={(event) => startInteraction("move", event)}
          onKeyDown={(event) => nudgeGeometry("move", event)}
          aria-label="Move Bible mini-player. Use arrow keys to reposition."
          title="Drag to move · Arrow keys to reposition"
        >
          <Grip size={16} aria-hidden="true" />
          {isVoice ? <Mic size={15} aria-hidden="true" /> : <BookOpen size={15} aria-hidden="true" />}
          <span>{isVoice ? "VOICE BIBLE" : "BIBLE READER"}</span>
        </button>
        <span className={`bible-context-status${activeBibleTool.isListening ? " is-listening" : ""}`}>
          <span className="bible-context-status-dot" />
          {status}
        </span>
      </div>

      <div className="bible-context-scroll" aria-live="polite">
        <strong className="bible-context-reference">
          {activeBibleTool.reference || (isVoice ? "Voice Bible search" : "Bible Reader")}
        </strong>
        <p className="bible-context-verse">
          {activeBibleTool.verseText || (isVoice ? "Tap the mic to find a passage" : "Continue where you left off")}
        </p>
        {activeBibleTool.voiceLiveText && (
          <p className="bible-context-live">“{activeBibleTool.voiceLiveText}”</p>
        )}
      </div>

      <div className="bible-context-actions">
        <button
          type="button"
          className={`bible-context-mic${activeBibleTool.isListening ? " is-listening" : ""}`}
          onClick={toggleBibleMic}
          disabled={isVoice && activeBibleTool.voiceUnsupported}
          aria-pressed={Boolean(activeBibleTool.voiceSession)}
          aria-label={micLabel}
          title={micLabel}
        >
          <Mic size={18} />
          <span>
            {isVoice
              ? activeBibleTool.isListening ? "Listening"
                : activeBibleTool.voiceSession ? "Session on" : "Voice search"
              : "Voice Bible"}
          </span>
        </button>
        <div className="bible-context-action-group">
          <button
            type="button"
            className="bible-context-expand"
            onClick={expandBibleTool}
            aria-label={isVoice ? "Expand Voice Bible" : "Expand Bible Reader"}
            title={isVoice ? "Open Voice Bible" : "Open Bible Reader"}
          >
            <Maximize2 size={16} />
            <span>Open {isVoice ? "Voice Bible" : "Reader"}</span>
          </button>
          <button
            type="button"
            className="bible-context-close"
            onClick={closeBibleTool}
            aria-label="Stop and close Bible session"
            title="Stop and close"
          >
            <X size={17} />
          </button>
        </div>
      </div>

      <button
        type="button"
        className="bible-context-resize"
        onPointerDown={(event) => startInteraction("resize", event)}
        onKeyDown={(event) => nudgeGeometry("resize", event)}
        aria-label="Resize Bible mini-player. Use arrow keys to resize."
        title="Drag to resize · Arrow keys to resize"
      >
        <Grip size={15} aria-hidden="true" />
      </button>
    </aside>
  );
}
