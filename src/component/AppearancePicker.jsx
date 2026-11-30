import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Palette, ChevronDown } from "lucide-react";
import { THEMES, applyThemeVars, themeVarsFor } from "./themes";
import { useTheme } from "../context/ThemeContext";
import "./themeDropdown.css";

/**
 * The Appearance control in the chat header's ⋮ menu.
 *
 * It used to offer a flat list of colour chips labelled "theme for this
 * conversation" — but the theme is global and saved to the account, and a
 * single chip tells you nothing about what the chat will look like. Each
 * option is now a miniature of the real thing, the copy says where the
 * change applies, "Match device" is selectable, and text size sits alongside
 * it because that's the other half of how the app reads.
 */

const MAX_Z = 2147483647;

const FONT_SIZES = [
  { key: "small",  label: "S",  title: "Small text" },
  { key: "medium", label: "M",  title: "Default text size" },
  { key: "large",  label: "L",  title: "Large text" },
  { key: "xlarge", label: "XL", title: "Extra large text" },
];

const ThemeCard = ({ themeKey, theme, selected, onSelect }) => {
  const v = theme.vars;
  return (
    <button
      type="button"
      role="menuitemradio"
      aria-checked={selected}
      className={`tdp-card${selected ? " is-selected" : ""}`}
      onClick={(e) => { e.stopPropagation(); onSelect(themeKey, e); }}
      title={theme.name}
    >
      <span
        className="tdp-card-stage"
        aria-hidden="true"
        style={{ background: v["--input-chatbox-bg-gradient"] || v["--input-bg-color"] }}
      >
        <span className="tdp-bubble tdp-bubble-in" style={{ background: v["--input-bubble-receiver"] }} />
        <span className="tdp-bubble tdp-bubble-out" style={{ background: v["--input-bubble-sender"] }} />
      </span>
      <span className="tdp-card-foot">
        <span className="tdp-dot" style={{ background: v["--input-accent"] }} aria-hidden="true" />
        <span className="tdp-card-name">{theme.name}</span>
        {selected && <span className="tdp-tick" aria-hidden="true">✓</span>}
      </span>
    </button>
  );
};

const AppearancePicker = ({
  onChange = () => {},
  currentTheme: externalTheme,
  containerRef = { current: null },
}) => {
  const hostRef = useRef(null);
  const panelRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState({ top: 0, left: 0, width: 316 });
  const {
    currentTheme,
    setCurrentTheme,
    chooseTheme,
    THEME_KEY,
    fontSize,
    chooseFontSize,
  } = useTheme();

  // Let a parent drive the selection if it wants to.
  useEffect(() => {
    if (!externalTheme || externalTheme === currentTheme) return;
    setCurrentTheme(externalTheme);
    if (containerRef.current) applyThemeVars(themeVarsFor(externalTheme), containerRef.current);
    try { localStorage.setItem(THEME_KEY, externalTheme); } catch { /* private mode */ }
  }, [externalTheme, containerRef, currentTheme, setCurrentTheme, THEME_KEY]);

  const computePosition = useCallback(() => {
    const btn = hostRef.current?.querySelector("button");
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    const vh = window.innerHeight;
    const width = Math.min(316, vw - 16);
    const maxH = Math.min(520, Math.max(0, vh - 16));
    const left = Math.min(Math.max(8, rect.right - width), vw - width - 8);
    let top = rect.bottom + 8;
    if (top + maxH > vh - 8) top = Math.max(8, vh - maxH - 8);
    setCoords({ top, left, width });
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const reposition = () => computePosition();
    const onKey = (e) => {
      if (e.key === "Escape") { e.stopPropagation(); setOpen(false); }
    };
    window.addEventListener("resize", reposition);
    window.addEventListener("scroll", reposition, true);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("resize", reposition);
      window.removeEventListener("scroll", reposition, true);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, computePosition]);

  // Close on a click outside the panel and its trigger.
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (panelRef.current?.contains(e.target)) return;
      if (hostRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    document.addEventListener("pointerdown", onDown, true);
    return () => document.removeEventListener("pointerdown", onDown, true);
  }, [open]);

  const toggleOpen = (event) => {
    event?.stopPropagation?.();
    if (open) { setOpen(false); return; }
    computePosition();
    requestAnimationFrame(() => setOpen(true));
  };

  /* Picking a theme keeps the panel open: the panel repaints in the new
     colours, so you can compare without reopening the menu each time. */
  const handleSelect = (key, event) => {
    event?.stopPropagation?.();
    (chooseTheme || setCurrentTheme)(key);
    onChange(key);
  };

  const activeName =
    currentTheme === "system" ? "Match device" : (THEMES[currentTheme]?.name || "Light");

  const Menu = (
    <div
      ref={panelRef}
      className="theme-dropdown-portal"
      style={{ position: "fixed", top: coords.top, left: coords.left, width: coords.width, zIndex: MAX_Z }}
      role="menu"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="theme-dropdown-panel">
        <div className="theme-dropdown-heading">
          <strong>Appearance</strong>
          <span>Applies across the app, on every device you sign in on.</span>
        </div>

        <button
          type="button"
          role="menuitemradio"
          aria-checked={currentTheme === "system"}
          className={`tdp-system${currentTheme === "system" ? " is-selected" : ""}`}
          onClick={(e) => handleSelect("system", e)}
        >
          <span className="tdp-system-swatch" aria-hidden="true" />
          <span className="tdp-system-copy">
            <strong>Match device</strong>
            <span>Light or dark, following your system</span>
          </span>
          {currentTheme === "system" && <span className="tdp-tick" aria-hidden="true">✓</span>}
        </button>

        <div className="tdp-section-label">Themes</div>
        <div className="tdp-grid" role="group" aria-label="Themes">
          {Object.keys(THEMES).map((key) => (
            <ThemeCard
              key={key}
              themeKey={key}
              theme={THEMES[key]}
              selected={currentTheme === key}
              onSelect={handleSelect}
            />
          ))}
        </div>

        <div className="tdp-section-label">Text size</div>
        <div className="tdp-sizes" role="group" aria-label="Text size">
          {FONT_SIZES.map((s) => (
            <button
              key={s.key}
              type="button"
              title={s.title}
              aria-pressed={fontSize === s.key}
              className={`tdp-size${fontSize === s.key ? " is-selected" : ""}`}
              onClick={(e) => { e.stopPropagation(); chooseFontSize?.(s.key); }}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );

  return (
    <>
      <div ref={hostRef} className="chatbox-theme-picker">
        <button
          type="button"
          className="tdp-trigger"
          aria-label={`Appearance — currently ${activeName}`}
          aria-expanded={open}
          aria-haspopup="menu"
          onClick={toggleOpen}
        >
          <Palette size={15} />
          <span className="tdp-trigger-label">{activeName}</span>
          <ChevronDown size={14} className={open ? "tdp-chev is-open" : "tdp-chev"} />
        </button>
      </div>
      {open && createPortal(Menu, document.body)}
    </>
  );
};

export default AppearancePicker;
