import { Check, Monitor } from "lucide-react";
import { useTheme } from "../../context/ThemeContext";
import { THEMES } from "../../component/themes";
import { Section, Segment } from "./shared";

const FONT_OPTIONS = [
  { value: "small", label: "Small" },
  { value: "medium", label: "Default" },
  { value: "large", label: "Large" },
  { value: "xlarge", label: "Larger" },
];

export default function Appearance() {
  const { currentTheme, chooseTheme, fontSize, chooseFontSize } = useTheme();

  const themes = [["system", null], ...Object.entries(THEMES)];

  return (
    <>
      <Section
        eyebrow="Appearance"
        title="Theme"
        desc="Colours the whole app — buttons, highlights, chat and backgrounds. Dark switches every screen to dark. Saved to your account, so it follows you to your other devices."
      >
        <div className="st-swatches" role="radiogroup" aria-label="Theme">
          {themes.map(([key, t]) => {
            const active =
              currentTheme === key ||
              (key === "Default" && currentTheme === "light") ||
              (key === "Dark" && currentTheme === "dark");
            const v = t?.vars || {};
            return (
              <button
                key={key}
                role="radio"
                aria-checked={active}
                className="st-swatch"
                onClick={() => chooseTheme(key)}
              >
                {/* Each preview shows the theme's real chat background and
                    bubble colours, so you choose by seeing rather than
                    guessing from a single accent chip. */}
                <span
                  className="st-swatch-preview"
                  style={{
                    background: key === "system"
                      ? "linear-gradient(105deg, #f8fafc 0 50%, #0b1120 50% 100%)"
                      : (v["--input-chatbox-bg-gradient"] || v["--input-bg-color"]),
                  }}
                >
                  {key === "system" ? (
                    <Monitor size={18} color="#64748b" />
                  ) : (
                    <>
                      <span style={{ background: v["--input-bubble-receiver"] }} className="st-swatch-bubble" />
                      <span style={{ background: v["--input-bubble-sender"] }} className="st-swatch-bubble st-swatch-bubble-2" />
                    </>
                  )}
                  {active && <span className="st-swatch-check"><Check size={12} /></span>}
                </span>
                <span className="st-swatch-name">{key === "system" ? "Match device" : t.name}</span>
              </button>
            );
          })}
        </div>
      </Section>

      <Section eyebrow="Reading" title="Text size" desc="Applies across the whole app.">
        <div className="sc-card">
          <Segment label="Text size" options={FONT_OPTIONS} value={fontSize} onChange={chooseFontSize} />
          <p className="st-preview-text">“Let all that you do be done in love.” — 1 Corinthians 16:14</p>
        </div>
      </Section>
    </>
  );
}
