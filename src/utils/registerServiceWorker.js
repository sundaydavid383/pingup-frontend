import { registerSW } from "virtual:pwa-register";
import toast from "react-hot-toast";
import { createElement } from "react";

// Registers the service worker WITHOUT ever reloading the page on its own.
// When a new version is deployed, the user gets a toast and chooses when to
// refresh — previously `autoUpdate` + `skipWaiting` reloaded every open tab
// the moment a deploy landed, which looked like the app "randomly reloading".
export function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;

  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      toast(
        (t) =>
          createElement(
            "span",
            { style: { display: "flex", alignItems: "center", gap: 12 } },
            "A new version is available.",
            createElement(
              "button",
              {
                onClick: () => {
                  toast.dismiss(t.id);
                  updateSW(true); // activates the new SW, then reloads once
                },
                style: {
                  background: "var(--primary, #1e40af)",
                  color: "#fff",
                  border: 0,
                  borderRadius: 6,
                  padding: "4px 10px",
                  fontWeight: 600,
                  cursor: "pointer",
                },
              },
              "Refresh"
            )
          ),
        { id: "sw-update", duration: Infinity, position: "bottom-center" }
      );
    },
    onRegisterError(err) {
      console.warn("Service worker registration failed:", err);
    },
  });
}
