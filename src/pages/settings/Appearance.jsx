import React, { useCallback } from "react";
import { Check, Monitor } from "lucide-react";
import axiosBase from "../../utils/axiosBase";
import { useTheme } from "../../context/ThemeContext";
import { THEMES } from "../../component/ThemeDropdown";
import { Section, Segment, useAutoSave } from "./shared";

const FONT_OPTIONS = [
  { value: "small", label: "Small" },
  { value: "medium", label: "Default" },
  { value: "large", label: "Large" },
  { value: "xlarge", label: "Larger" },
];

// Every theme (including the named accent themes) is saved to the account,
// so it follows you to your other devices.
const serverTheme = (t) => (t === "Default" ? "light" : t === "Dark" ? "dark" : t);

export default function Appearance() {
  const { currentTheme, setCurrentTheme, fontSize, setFontSize } = useTheme();

  const save = useCallback((body) => axiosBase.put("/api/settings/theme", body), []);
  const { status, queue } = useAutoSave(save);

  const pickTheme = (key) => {
    setCurrentTheme(key);
    queue({ theme: serverTheme(key) });
  };
  const pickFont = (size) => {
    setFontSize(size);
    queue({ fontSize: size });
  };

  const themes = [["system", { name: "Match device", vars: {} }], ...Object.entries(THEMES)];

  return (
    <>
      <Section eyebrow="Appearance" title="Accent theme" desc="Colours the whole app — buttons, highlights, chat and backgrounds. Dark switches every screen to dark. Saved to your account, so it follows you to your other devices." status={status}>
        <div className="st-swatches" role="radiogroup" aria-label="Theme">
          {themes.map(([key, t]) => {
            const active = currentTheme === key || (key === "Default" && currentTheme === "light") || (key === "Dark" && currentTheme === "dark");
            const accent = t.vars?.["--primary"] || "var(--sc-ember)";
            const bg = t.vars?.["--input-bg-color"] || "var(--sc-ink-800)";
            return (
              <button key={key} role="radio" aria-checked={active} className="st-swatch" onClick={() => pickTheme(key)}>
                <span className="st-swatch-preview" style={{ background: bg }}>
                  {key === "system" ? <Monitor size={18} color="var(--sc-text-2)" /> : (
                    <>
                      <span style={{ background: accent }} className="st-swatch-bubble" />
                      <span style={{ background: accent, opacity: 0.45 }} className="st-swatch-bubble st-swatch-bubble-2" />
                    </>
                  )}
                  {active && <span className="st-swatch-check"><Check size={12} /></span>}
                </span>
                <span className="st-swatch-name">{t.name}</span>
              </button>
            );
          })}
        </div>
      </Section>

      <Section eyebrow="Reading" title="Text size" desc="Applies across the whole app.">
        <div className="sc-card">
          <Segment label="Text size" options={FONT_OPTIONS} value={fontSize} onChange={pickFont} />
          <p className="st-preview-text">“Let all that you do be done in love.” — 1 Corinthians 16:14</p>
        </div>
      </Section>
    </>
  );
}
