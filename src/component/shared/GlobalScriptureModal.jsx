import React, { useEffect, useRef } from "react";
import { useSwipeable } from "react-swipeable";
import { useScripture } from "../../context/ScriptureContext";
import { useExclusiveOverlay } from "../../context/OverlayContext";
import { BookOpen, Maximize2, X } from "lucide-react";
import "./globalscripturemodal.css";

export default function GlobalScriptureModal() {
  const { scriptureState, isGuidanceModalOpen, closeScripture } = useScripture();
  // A dialog: opening the page guide, voice search or the support drawer
  // closes this sheet rather than layering on top of it.
  const visible = useExclusiveOverlay(
    "scripture-sheet",
    Boolean(scriptureState.isModalOpen && !isGuidanceModalOpen),
    closeScripture,
    "dialog"
  );
  return visible ? <ScriptureSheet /> : null;
}

function ScriptureSheet() {
  const {
    scriptureState,
    closeScripture,
    toggleFullPage,
  } = useScripture();
  const modalRef = useRef(null);
  const contentRef = useRef(null);

  const handlers = useSwipeable({
    onSwipedDown: ({ velocity }) => {
      if (velocity > 0.5) closeScripture();
    },
    onSwipedUp: () => toggleFullPage(),
    trackMouse: false,
    trackTouch: true,
    delta: 50,
  });

  useEffect(() => {
    const previousFocus = document.activeElement;
    modalRef.current?.querySelector("button")?.focus({ preventScroll: true });

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        closeScripture();
        return;
      }
      if (event.key !== "Tab") return;

      const buttons = modalRef.current?.querySelectorAll("button:not(:disabled)");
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

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      previousFocus?.focus?.({ preventScroll: true });
    };
  }, [closeScripture]);

  useEffect(() => {
    const originalStyle = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = originalStyle;
    };
  }, []);

  return (
    <div
      className="scripture-modal-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) closeScripture();
      }}
    >
      <section
        ref={modalRef}
        {...handlers}
        className="scripture-modal-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="scripture-modal-title"
      >
        <div className="scripture-modal-grab-area" aria-hidden="true">
          <span className="scripture-modal-grab" />
        </div>

        <header className="scripture-modal-header">
          <div className="scripture-modal-heading">
            <span className="scripture-modal-eyebrow">
              <BookOpen size={14} />
              Scripture
            </span>
            <h2 id="scripture-modal-title">
              {scriptureState.reference || "Scripture"}
            </h2>
          </div>
          <div className="scripture-modal-actions">
            <button
              type="button"
              className="scripture-modal-action scripture-modal-expand"
              onClick={toggleFullPage}
              aria-label="Open scripture in full page"
              title="Open full page"
            >
              <Maximize2 size={17} />
              <span>Open page</span>
            </button>
            <button
              type="button"
              className="scripture-modal-action scripture-modal-close"
              onClick={closeScripture}
              aria-label="Close scripture"
              title="Close"
            >
              <X size={18} />
            </button>
          </div>
        </header>

        <p className="scripture-modal-hint">
          Swipe down to close <span aria-hidden="true">·</span> swipe up to open the full reader
        </p>

        <div ref={contentRef} className="scripture-modal-content">
          {scriptureState.reference ? (
            <ScriptureContent reference={scriptureState.reference} />
          ) : (
            <div className="scripture-modal-empty">
              <BookOpen size={22} />
              <p>Select a verse to view</p>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

function ScriptureContent({ reference }) {
  return (
    <div className="scripture-modal-passage">
      <div className="scripture-modal-loading-mark" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
      <p>{reference}</p>
      <span>Loading verse content…</span>
    </div>
  );
}
