import { createContext, useContext, useEffect, useState, useCallback, useRef } from "react";
import axiosBase from "../utils/axiosBase";
import { useAuth } from "./AuthContext";
// Import the theme data and helper from your component file
import { THEMES, applyThemeVars, themeVarsFor, themeMode } from "../component/themes";

const ThemeContext = createContext();
const THEME_KEY = "chat_theme_pref";

// Map settings values to theme keys
const themeMap = {
  'light': 'Default',
  'dark': 'Dark',
  'system': 'system',
  'Default': 'Default',
  'Dark': 'Dark',
  'Ocean': 'Ocean',
  'Forest': 'Forest',
  'Candy': 'Candy'
};

// Get system preference
const getSystemTheme = () => {
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'Dark' : 'Default';
  }
  return 'Default';
};

// Get effective theme based on current setting. Every theme in THEMES is
// valid (the old map only knew five, so e.g. "Purple" silently became Light).
const getEffectiveTheme = (themeSetting) => {
  if (themeSetting === 'system') return getSystemTheme();
  if (THEMES[themeSetting]) return themeSetting;
  return themeMap[themeSetting] || 'Default';
};

const FONT_KEY = "sc_font_size";
// Theme keys ⇄ the values stored on the account (light/dark kept for older clients).
const toServerTheme = (k) => (k === "Default" ? "light" : k === "Dark" ? "dark" : k);
const fromServerTheme = (v) => (v === "light" ? "Default" : v === "dark" ? "Dark" : v);
export const FONT_SCALE = { small: "14px", medium: "16px", large: "17.5px", xlarge: "19px" };

export const ThemeProvider = ({ children }) => {
  // Text size scales every rem-based size in the app (Tailwind uses rem).
  const [fontSize, setFontSize] = useState(() => localStorage.getItem(FONT_KEY) || "medium");
  useEffect(() => {
    localStorage.setItem(FONT_KEY, fontSize);
    document.documentElement.style.fontSize = FONT_SCALE[fontSize] || FONT_SCALE.medium;
  }, [fontSize]);

  const [currentTheme, setCurrentTheme] = useState(() => {
    // Check localStorage first
    const stored = localStorage.getItem(THEME_KEY);
    if (stored) return stored;
    // Default to system if no stored value
    return 'system';
  });

  // Apply theme with transition to avoid flash
  const applyTheme = useCallback((themeKey) => {
    const effectiveTheme = getEffectiveTheme(themeKey);
    // Add transition class before applying theme
    document.documentElement.classList.add('theme-transitioning');

    // The full token set: accent scale + light/dark surfaces for the whole app.
    applyThemeVars(themeVarsFor(effectiveTheme));
    document.documentElement.setAttribute("data-theme", effectiveTheme);
    // data-mode drives every dark-mode rule (dark.css, pro.css, page styles).
    document.documentElement.setAttribute("data-mode", themeMode(effectiveTheme));
    document.documentElement.style.colorScheme = themeMode(effectiveTheme);
    // Browser UI (Android address bar etc.) follows the theme too.
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", themeMode(effectiveTheme) === "dark" ? "#0b1120" : (THEMES[effectiveTheme]?.vars["--primary"] || "#2f5bd8"));

    // Remove transition class after animation
    setTimeout(() => {
      document.documentElement.classList.remove('theme-transitioning');
    }, 300);
  }, []);

  useEffect(() => {
    // 1. Save to local storage
    localStorage.setItem(THEME_KEY, currentTheme);

    // 2. Apply the CSS variables to the document root immediately
    applyTheme(currentTheme);
  }, [currentTheme, applyTheme]);

  // Listen for system preference changes
  useEffect(() => {
    if (currentTheme !== 'system') return;

    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = () => {
      applyTheme('system');
    };

    mediaQuery.addEventListener('change', handleChange);
    return () => mediaQuery.removeEventListener('change', handleChange);
  }, [currentTheme, applyTheme]);

  // ── Sync with the account so the theme follows you to every device ──
  const { token } = useAuth() || {};
  const saveTimer = useRef(null);
  const pendingSave = useRef({});
  const hasLocalThemeSelection = useRef(false);
  const selectionOwnerRef = useRef(token);
  const persist = useCallback((patch) => {
    if (!localStorage.getItem("token")) return;
    pendingSave.current = { ...pendingSave.current, ...patch };
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      const body = pendingSave.current;
      pendingSave.current = {};
      axiosBase.put("/api/settings/theme", body).catch((error) => {
        console.error("Unable to save theme preferences:", error);
      });
    }, 400);
  }, []);

  useEffect(() => {
    if (selectionOwnerRef.current !== token) {
      selectionOwnerRef.current = token;
      hasLocalThemeSelection.current = false;
    }
  }, [token]);

  useEffect(() => {
    if (!token) return;
    let alive = true;
    axiosBase
      .get("/api/settings")
      .then(({ data }) => {
        if (!alive) return;
        const tp = data?.settings?.themePreferences || {};
        if (tp.syncedAt) {
          // The account has a saved choice: adopt it on this device.
          const key = fromServerTheme(tp.theme);
          if (!hasLocalThemeSelection.current && key && (key === "system" || THEMES[key])) {
            setCurrentTheme(key);
          }
          if (tp.fontSize && FONT_SCALE[tp.fontSize]) setFontSize(tp.fontSize);
        } else if (!hasLocalThemeSelection.current) {
          // Never saved before: keep this device's look and save it to the account.
          persist({
            theme: toServerTheme(localStorage.getItem(THEME_KEY) || "system"),
            fontSize: localStorage.getItem(FONT_KEY) || "medium",
          });
        }
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [token, persist]);

  /** A theme the user picked (saved to their account). */
  const chooseTheme = useCallback((key) => {
    if (key !== "system" && !THEMES[key]) return;
    hasLocalThemeSelection.current = true;
    applyTheme(key);
    setCurrentTheme(key);
    persist({ theme: toServerTheme(key) });
  }, [applyTheme, persist]);
  /** A text size the user picked (saved to their account). */
  const chooseFontSize = useCallback((size) => {
    setFontSize(size);
    persist({ fontSize: size });
  }, [persist]);

  // Provide a function to get the current effective theme
  const getEffectiveThemeKey = useCallback(() => {
    return getEffectiveTheme(currentTheme);
  }, [currentTheme]);

  return (
    <ThemeContext.Provider value={{
      currentTheme,
      setCurrentTheme,
      fontSize,
      setFontSize,
      chooseTheme,
      chooseFontSize,
      toServerTheme,
      THEME_KEY,
      getEffectiveTheme: getEffectiveThemeKey
    }}>
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => useContext(ThemeContext);
