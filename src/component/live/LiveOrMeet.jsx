// LiveOrMeet — the "start something" panel at the top of the feed. One framed
// module with two weighted tiles (broadcast vs. confer) and a join-by-link
// row, so the difference between Live and Meeting reads at a glance instead of
// taking a paragraph each. Styling lives in styles/live.css.
import { useState } from "react";
import {
  Radio, Video, Link2, X, ArrowRight, MessageSquare,
  Mic, MonitorUp, Users, Sparkles,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useLive } from "../../context/LiveContext";
import "../../styles/live.css";

/** Pull the meeting code out of a pasted link or a bare code. */
function parseCode(raw) {
  const v = (raw || "").trim();
  if (!v) return "";
  const m = v.match(/\/meet\/([^/?#\s]+)/);
  return m ? m[1] : v;
}

/** One choice tile. The hue comes from the CSS variant class. */
function Tile({ variant, icon, title, blurb, tags, cta, onClick }) {
  return (
    <button type="button" className={`lom-tile lom-tile--${variant}`} onClick={onClick}>
      <span className="lom-tile__glow" aria-hidden="true" />
      <span className="lom-tile__badge">{icon}</span>

      <span className="lom-tile__title">{title}</span>
      <span className="lom-tile__blurb">{blurb}</span>

      <span className="lom-tile__tags">
        {tags.map(({ key, icon: tagIcon, label }) => (
          <span className="lom-tag" key={key}>
            {tagIcon}{label}
          </span>
        ))}
      </span>

      <span className="lom-tile__cta">
        {cta}
        <ArrowRight size={14} />
      </span>
    </button>
  );
}

export default function LiveOrMeet() {
  const live = useLive();
  const navigate = useNavigate();
  const [joining, setJoining] = useState(false);
  const [code, setCode] = useState("");

  const submitJoin = (e) => {
    e.preventDefault();
    const c = parseCode(code);
    if (c) navigate(`/meet/${encodeURIComponent(c)}`);
  };

  return (
    <section className="lom" aria-label="Go live or start a meeting">
      <header className="lom-head">
        <span className="lom-eyebrow">
          <Sparkles size={11} /> Start something
        </span>
        <h2 className="lom-heading">Gather your circle in real time</h2>
      </header>

      <div className="lom-tiles">
        <Tile
          variant="live"
          icon={<Radio size={20} />}
          title="Go Live"
          blurb="Broadcast to an audience the moment you're ready."
          tags={[
            { key: "chat", icon: <MessageSquare size={11} />, label: "Live comments" },
            { key: "guests", icon: <Mic size={11} />, label: "Guest speakers" },
          ]}
          cta="Start broadcasting"
          onClick={() => live?.openStudio?.()}
        />

        <Tile
          variant="meet"
          icon={<Video size={20} />}
          title="Start a Meeting"
          blurb="A private room where everyone can speak and be seen."
          tags={[
            { key: "cam", icon: <Users size={11} />, label: "Everyone on camera" },
            { key: "screen", icon: <MonitorUp size={11} />, label: "Screen share" },
          ]}
          cta="Open a room"
          onClick={() => navigate("/meetings")}
        />
      </div>

      <div className="lom-foot">
        {joining ? (
          <form className="lom-joinbox" onSubmit={submitJoin}>
            <Link2 size={14} />
            <input
              className="lom-joininput"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="Paste a meeting link or code"
              aria-label="Meeting link or code"
              autoFocus
            />
            <button type="submit" className="lom-joinbtn" disabled={!parseCode(code)}>Join</button>
            <button
              type="button"
              className="lom-joinx"
              onClick={() => { setJoining(false); setCode(""); }}
              aria-label="Cancel"
            >
              <X size={15} />
            </button>
          </form>
        ) : (
          <>
            <span className="lom-foot__hint">Been invited to a room?</span>
            <button type="button" className="lom-join" onClick={() => setJoining(true)}>
              <Link2 size={14} /> Join with a link
            </button>
          </>
        )}
      </div>
    </section>
  );
}
