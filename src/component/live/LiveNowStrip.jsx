// LiveNowStrip — "Live now" row at the top of the feed.
import { useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { Radio, Eye } from "lucide-react";
import { useLive } from "../../context/LiveContext";
import { useAuth } from "../../context/AuthContext";
import ProfileAvatar from "../shared/ProfileAvatar";
import "../../styles/live.css";

export default function LiveNowStrip() {
  const live = useLive();
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();

  // Notification links open /?live=<id>
  useEffect(() => {
    const id = params.get("live");
    if (!id || !live) return;
    live.watch(id);
    params.delete("live");
    setParams(params, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  if (!live) return null;
  const others = live.lives.filter((l) => String(l.host?._id) !== String(user?._id));
  const mine = live.lives.find((l) => String(l.host?._id) === String(user?._id));

  return (
    <section className="ln" aria-label="Live now">
      <div className="ln-head">
        <h2><span className="ln-dot" /> Live now</h2>
        {others.length > 0 && <span className="ln-count">{others.length} live</span>}
      </div>
      <div className="ln-row">
        <button type="button" className="ln-card ln-go" onClick={mine ? undefined : live.openStudio} disabled={!!mine}>
          <span className="ln-go-icon"><Radio size={22} /></span>
          <span className="ln-go-title">{mine ? "You're live" : "Go live"}</span>
          <span className="ln-go-sub">{mine ? `${mine.viewers} watching` : "Share a moment, a sermon or a prayer"}</span>
        </button>
        {others.map((l) => (
          <button key={l.liveId} type="button" className="ln-card" onClick={() => live.watch(l.liveId)} aria-label={`Watch ${l.host?.name}'s live video: ${l.title}`}>
            <span className="ln-avatar">
              <ProfileAvatar user={{ name: l.host?.name || "User", profilePicUrl: l.host?.profilePicUrl, profilePicBackground: l.host?.profilePicBackground }} size={52} />
              <span className="ln-badge">LIVE</span>
            </span>
            <span className="ln-name">{l.host?.name}</span>
            <span className="ln-title">{l.title}</span>
            <span className="ln-viewers"><Eye size={12} /> {l.viewers}</span>
          </button>
        ))}
        {others.length === 0 && (
          <div className="ln-empty">No one is live right now. When people you can see go live, they'll show up here.</div>
        )}
      </div>
    </section>
  );
}
