// LiveNowStrip — the "Live now" row at the top of the feed.
import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Radio, Eye, ChevronLeft, ChevronRight, Lock } from "lucide-react";
import { useLive } from "../../context/LiveContext";
import { useAuth } from "../../context/AuthContext";
import ProfileAvatar from "../shared/ProfileAvatar";
import { avatarColor } from "../../utils/avatarColor";
import "../../styles/live.css";

/** "just now" / "7m" / "1h 12m" — how long a stream has been running. */
function elapsed(startedAt) {
  if (!startedAt) return "";
  const secs = Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
  if (secs < 60) return "just started";
  const mins = Math.floor(secs / 60);
  if (mins < 60) return `${mins}m`;
  return `${Math.floor(mins / 60)}h ${mins % 60}m`;
}

export default function LiveNowStrip() {
  const live = useLive();
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const rowRef = useRef(null);
  const [edge, setEdge] = useState({ left: false, right: false });

  // A minute tick keeps the "live for 12m" labels honest.
  const [, setBeat] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setBeat((n) => n + 1), 60000);
    return () => clearInterval(id);
  }, []);

  // Notification links open /?live=<id>
  useEffect(() => {
    const id = params.get("live");
    if (!id || !live) return;
    live.watch(id);
    params.delete("live");
    setParams(params, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  // Read the array once: `live?.lives || []` inside the memos below would be
  // a fresh array on every render, so neither memo would ever hold.
  const lives = live?.lives;
  const others = useMemo(
    () => (lives || []).filter((l) => String(l.host?._id) !== String(user?._id)),
    [lives, user?._id]
  );
  const mine = useMemo(
    () => (lives || []).find((l) => String(l.host?._id) === String(user?._id)),
    [lives, user?._id]
  );

  /* Arrow affordances: only shown when there is actually more to scroll. */
  useEffect(() => {
    const row = rowRef.current;
    if (!row) return;
    const sync = () => {
      const max = row.scrollWidth - row.clientWidth;
      setEdge({ left: row.scrollLeft > 8, right: row.scrollLeft < max - 8 });
    };
    sync();
    row.addEventListener("scroll", sync, { passive: true });
    const ro = new ResizeObserver(sync);
    ro.observe(row);
    return () => { row.removeEventListener("scroll", sync); ro.disconnect(); };
  }, [others.length]);

  const nudge = (dir) => {
    rowRef.current?.scrollBy({ left: dir * 220, behavior: "smooth" });
  };

  if (!live) return null;

  /* Nothing to watch: one slim prompt instead of a big empty shelf. */
  if (others.length === 0) {
    return (
      <section className="ln ln--quiet" aria-label="Live now">
        <span className="ln-quiet-icon"><Radio size={17} /></span>
        <div className="ln-quiet-text">
          <strong>{mine ? "You're live right now" : "No one is live"}</strong>
          {/* When nobody is live there is no second line: the LiveOrMeet panel
              above already invites the user to start a stream. */}
          {mine && <span>{`${mine.viewers} watching · ${elapsed(mine.startedAt)}`}</span>}
        </div>
        <button
          type="button"
          className="ln-quiet-btn"
          onClick={mine ? () => live.openStudio?.() : live.openStudio}
        >
          {mine ? "Open studio" : "Go live"}
        </button>
      </section>
    );
  }

  return (
    <section className="ln" aria-label="Live now">
      <div className="ln-head">
        <h2><span className="ln-dot" aria-hidden="true" /> Live now</h2>
        <span className="ln-count">{others.length} live</span>
      </div>

      <div className="ln-rail">
        {edge.left && (
          <button type="button" className="ln-nav ln-nav--left" onClick={() => nudge(-1)} aria-label="Scroll left">
            <ChevronLeft size={18} />
          </button>
        )}

        <div className="ln-row" ref={rowRef}>
          <button
            type="button"
            className="ln-card ln-go"
            onClick={live.openStudio}
            aria-label={mine ? "Open your live studio" : "Start a live video"}
          >
            <span className="ln-go-icon"><Radio size={22} /></span>
            <span className="ln-go-title">{mine ? "You're live" : "Go live"}</span>
            <span className="ln-go-sub">
              {mine ? `${mine.viewers} watching` : "Share a moment"}
            </span>
          </button>

          {others.map((l) => {
            const tint = avatarColor(l.host).flat;
            return (
              <button
                key={l.liveId}
                type="button"
                className="ln-card ln-tile"
                style={{ "--ln-tint": tint }}
                onClick={() => live.watch(l.liveId)}
                aria-label={`Watch ${l.host?.name}'s live video: ${l.title}`}
              >
                <span className="ln-stage" aria-hidden="true">
                  <span className="ln-stage-glow" />
                  <ProfileAvatar user={l.host} size={62} ring={false} />
                </span>

                <span className="ln-pill">
                  <i aria-hidden="true" />LIVE
                </span>

                <span className="ln-stats">
                  <span className="ln-stat"><Eye size={11} />{l.viewers}</span>
                  {l.audience !== "public" && (
                    <span className="ln-stat" title="Only your circle"><Lock size={10} /></span>
                  )}
                </span>

                <span className="ln-meta">
                  <span className="ln-name">{l.host?.name || l.host?.username}</span>
                  <span className="ln-title">{l.title || "Live video"}</span>
                  <span className="ln-since">{elapsed(l.startedAt)}</span>
                </span>
              </button>
            );
          })}
        </div>

        {edge.right && (
          <button type="button" className="ln-nav ln-nav--right" onClick={() => nudge(1)} aria-label="Scroll right">
            <ChevronRight size={18} />
          </button>
        )}
      </div>
    </section>
  );
}
