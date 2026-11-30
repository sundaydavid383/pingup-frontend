// /meet/:code — where shared meeting links land.
import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Video, Clock, CalendarX, Lock, UserX, Ban, Link2Off, Loader2, Radio, DoorOpen, RefreshCw } from "lucide-react";
import toast from "react-hot-toast";
import { useMeet } from "../context/MeetContext";
import ProfileAvatar from "../component/shared/ProfileAvatar";
import { meetingsApi, formatWhen, formatDuration } from "../utils/meetingsApi";
import "../styles/meetings.css";

const BLOCKED_STATES = {
  NOT_FOUND: { icon: Link2Off, title: "This link doesn’t work", text: "The meeting may have been deleted, or the link was copied incorrectly." },
  CANCELLED: { icon: CalendarX, title: "This meeting was cancelled" },
  ENDED: { icon: Clock, title: "This meeting has ended" },
  REMOVED: { icon: UserX, title: "You were removed from this meeting", text: "A host removed you, so you can’t rejoin." },
  BLOCKED: { icon: Ban, title: "You can’t join this meeting" },
  NOT_INVITED: { icon: Lock, title: "This meeting is private", text: "Only invited people can join. Ask the host to invite you." },
};

function useCountdown(target) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!target) return undefined;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [target]);
  if (!target) return null;
  const s = Math.max(0, Math.floor((new Date(target).getTime() - now) / 1000));
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return { done: s === 0, text: d ? `${d}d ${h}h ${m}m` : h ? `${h}h ${m}m ${sec}s` : `${m}m ${String(sec).padStart(2, "0")}s` };
}

export default function MeetJoin() {
  const { code } = useParams();
  const meet = useMeet();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      setData(await meetingsApi.preview(code));
    } catch (e) {
      if (e.code === "NOT_FOUND" || e.status === 404) setData({ access: { allowed: false, code: "NOT_FOUND" } });
      else setError(e.message);
    }
  }, [code]);

  useEffect(() => { load(); }, [load]);

  const m = data?.meeting;
  const access = data?.access;
  // "Too early" unlocks 15 minutes before the start — re-check when it does.
  const unlockAt = access?.code === "TOO_EARLY" && m ? new Date(new Date(m.startAt).getTime() - 15 * 60000) : null;
  const countdown = useCountdown(unlockAt);
  useEffect(() => { if (countdown?.done) load(); }, [countdown?.done, load]);

  const join = async () => {
    if (!m) return;
    setBusy(true);
    try {
      if (m.myInvite?.status === "pending") await meetingsApi.respond(m._id, "accepted");
      meet?.openMeeting(m.roomId || `mt_${m._id}`, { groupName: m.title, video: true, code: m.code, meetingId: m._id });
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  if (error) {
    return (
      <div className="mj-page"><div className="mj-card">
        <div className="mj-icon is-bad"><RefreshCw size={24} /></div>
        <h1>Couldn’t open this meeting</h1>
        <p>{error}</p>
        <div className="mj-actions"><button type="button" className="pro-btn pro-btn-primary" onClick={load}>Try again</button></div>
      </div></div>
    );
  }
  if (!data) {
    return <div className="mj-page"><div className="mj-card"><Loader2 size={26} className="mg-spin" /><p>Opening meeting…</p></div></div>;
  }

  const blocked = !access.allowed && access.code !== "TOO_EARLY" ? BLOCKED_STATES[access.code] || { icon: Lock, title: "You can’t join this meeting" } : null;
  if (blocked) {
    const Icon = blocked.icon;
    return (
      <div className="mj-page">
        <div className="mj-card">
          <div className="mj-icon is-bad"><Icon size={24} /></div>
          <h1>{blocked.title}</h1>
          {(blocked.text || access.message) && <p>{blocked.text || access.message}</p>}
          {m?.title && m.title !== "Private meeting" && <p className="mj-when">{m.title}</p>}
          <div className="mj-actions"><Link to="/meetings" className="pro-btn pro-btn-primary">Go to meetings</Link></div>
        </div>
      </div>
    );
  }

  const live = m.status === "live";
  return (
    <div className="mj-page">
      <div className="mj-card">
        <div className="mj-icon">{live ? <Radio size={24} /> : <Video size={24} />}</div>
        <h1>{m.title}</h1>
        {m.description && <p>{m.description}</p>}
        <div className="mj-when"><Clock size={14} /> {formatWhen(m.startAt)} · {formatDuration(m.durationMin)}</div>
        <div><span className="mj-host"><ProfileAvatar user={m.host} size={24} /> Hosted by {m.host?.name}</span></div>
        {m.live && <p><b>{m.live.count}</b> {m.live.count === 1 ? "person is" : "people are"} in the meeting now</p>}

        {access.code === "TOO_EARLY" ? (
          <>
            <p>You can join 15 minutes before it starts.</p>
            {countdown && <p>Opens in <span className="mj-count">{countdown.text}</span></p>}
            {m.myInvite?.status === "pending" && (
              <div className="mj-actions">
                <button type="button" className="pro-btn pro-btn-secondary" onClick={async () => { try { await meetingsApi.respond(m._id, "declined"); toast.success("Declined"); load(); } catch (e) { toast.error(e.message); } }}>Decline</button>
                <button type="button" className="pro-btn pro-btn-primary" onClick={async () => { try { await meetingsApi.respond(m._id, "accepted"); toast.success("You’re going"); load(); } catch (e) { toast.error(e.message); } }}>Accept invitation</button>
              </div>
            )}
          </>
        ) : (
          <>
            {access.needsAdmission && <p><DoorOpen size={14} style={{ verticalAlign: -2 }} /> A host will let you in.</p>}
            <div className="mj-actions">
              <Link to="/meetings" className="pro-btn pro-btn-secondary">Not now</Link>
              <button type="button" className="pro-btn pro-btn-primary" onClick={join} disabled={busy || meet?.session?.stage === "in"}>
                {busy && <Loader2 size={15} className="mg-spin" />}
                <Video size={16} /> {access.needsAdmission ? "Ask to join" : live ? "Join now" : access.role === "host" || access.role === "cohost" ? "Start meeting" : "Join"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
