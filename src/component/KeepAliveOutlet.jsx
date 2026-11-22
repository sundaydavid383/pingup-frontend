// KeepAliveOutlet — keeps the main pages alive while you move around the app.
//
// Instead of unmounting a page when you leave it (losing its scroll position,
// open chat, chapter, search results, settings tab…), the page is hidden and
// shown again exactly as it was when you come back — like switching tabs in
// X. Each kept page has its own scroll area, so positions never interfere.
//
// While hidden, a page:
//   • sees a frozen copy of the URL it last had (so it doesn't react to other
//     pages' URLs), and
//   • gets usePageActive() === false, and its audio/video is paused.
//
// Coming back via a plain link (e.g. the sidebar's "/settings") reopens the
// page where you left it ("/settings?tab=privacy", "/bible/John/3").
import { useContext, useEffect, useLayoutEffect, useRef } from "react";
import { useLocation, useNavigate, useNavigationType, useOutlet, UNSAFE_LocationContext } from "react-router-dom";
import { PageActiveContext } from "../context/PageActivity";

// Which URLs belong to which kept page.
const KEPT = [
  { key: "/", match: (p) => p === "/" },
  { key: "/discover", match: (p) => p === "/discover" },
  { key: "/connections", match: (p) => p === "/connections" },
  { key: "/messages", match: (p) => p === "/messages" },
  { key: "/notification", match: (p) => p === "/notification" },
  { key: "/scriptures", match: (p) => p === "/scriptures" },
  { key: "/settings", match: (p) => p === "/settings" },
  { key: "/bible", match: (p) => p === "/bible" || p.startsWith("/bible/") },
];
const keyFor = (pathname) => KEPT.find((k) => k.match(pathname))?.key || null;

function Frame({ active, frameClass, children }) {
  const ref = useRef(null);
  // Hidden pages go quiet: pause any audio or video playing inside them.
  useEffect(() => {
    if (active || !ref.current) return;
    ref.current.querySelectorAll("video, audio").forEach((m) => {
      try { m.pause(); } catch { /* ignore */ }
    });
  }, [active]);
  return (
    <div
      ref={ref}
      className={`ka-frame ${frameClass || ""}`}
      data-scroll-root={active ? "" : undefined}
      aria-hidden={active ? undefined : true}
      style={{ display: active ? "block" : "none" }}
    >
      <PageActiveContext.Provider value={active}>{children}</PageActiveContext.Provider>
    </div>
  );
}

export default function KeepAliveOutlet({ frameClass }) {
  const outlet = useOutlet();
  const location = useLocation();
  const navigationType = useNavigationType();
  const navigate = useNavigate();
  const locationCtx = useContext(UNSAFE_LocationContext);
  const pages = useRef(new Map()); // key -> { element, ctx (frozen location context), url }
  const lastKey = useRef(null);

  const key = keyFor(location.pathname);
  const url = location.pathname + location.search;

  // Re-entering a kept page through its plain address (no query, base path):
  // reopen it where you left off instead of resetting it.
  const saved = key ? pages.current.get(key) : null;
  const restoreTo =
    key && saved && lastKey.current !== key && location.pathname === key && !location.search && saved.url !== url && navigationType !== "POP"
      ? saved.url
      : null;

  if (key && !restoreTo) {
    pages.current.set(key, { element: outlet, ctx: locationCtx, url });
  }

  useLayoutEffect(() => {
    if (restoreTo) {
      navigate(restoreTo, { replace: true });
      return;
    }
    lastKey.current = key;
  });

  const showKey = key; // while restoring, the saved page is shown as it was
  return (
    <>
      {[...pages.current.entries()].map(([k, page]) => (
        <Frame key={k} active={k === showKey} frameClass={frameClass}>
          <UNSAFE_LocationContext.Provider value={page.ctx}>{page.element}</UNSAFE_LocationContext.Provider>
        </Frame>
      ))}
      {!key && (
        // Other pages (a post, a profile, a single chat…) open fresh each time.
        <Frame key={`t:${location.pathname}`} active frameClass={frameClass}>
          {outlet}
        </Frame>
      )}
    </>
  );
}
