// Meetings — schedule, invite, manage and join meetings.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  CalendarPlus, Video, Copy, Check, Users, Clock, X, Loader2, Lock, Link2, MoreHorizontal, Pencil, UserPlus,
  CalendarX, Trash2, ShieldPlus, ShieldMinus, UserX, Undo2, Search, Radio, CalendarDays, Inbox, History,
} from "lucide-react";
import toast from "react-hot-toast";
import { useSocket } from "../context/SocketContext";
import { useMeet } from "../context/MeetContext";
import { useAuth } from "../context/AuthContext";
import ProfileAvatar from "../component/shared/ProfileAvatar";
import { meetingsApi, meetingLink, formatWhen, formatDuration, STATUS_LABEL } from "../utils/meetingsApi";
import "../styles/meetings.css";

const DURATIONS = [15, 30, 45, 60, 90, 120, 180, 240];
const TABS = [
  { id: "upcoming", label: "Upcoming", icon: CalendarDays },
  { id: "invites", label: "Invitations", icon: Inbox },
  { id: "past", label: "Past", icon: History },
];

const pad = (n) => String(n).padStart(2, "0");
const toDateInput = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toTimeInput = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const nextSlot = () => {
  const d = new Date(Date.now() + 30 * 60000);
  d.setMinutes(d.getMinutes() < 30 ? 30 : 60, 0, 0);
  return d;
};
const newKey = () => (crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`);

function useCopy() {
  const [copied, setCopied] = useState(null);
  const copy = async (text, id) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(id);
      setTimeout(() => setCopied(null), 1600);
    } catch {
      toast.error("Couldn't copy — try again");
    }
  };
  return [copied, copy];
}

/* ───────────────────────── confirm dialog ───────────────────────── */
function Confirm({ state, onClose }) {
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState("");
  useEffect(() => setReason(""), [state]);
  if (!state) return null;
  const go = async () => {
    setBusy(true);
    try {
      await state.onConfirm(reason);
      onClose();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mg-back" onClick={onClose}>
      <div className="mg-dialog" role="alertdialog" aria-modal="true" aria-label={state.title} onClick={(e) => e.stopPropagation()}>
        <h3>{state.title}</h3>
        {state.text && <p>{state.text}</p>}
        {state.withReason && (
          <textarea className="mg-input" rows={3} maxLength={300} placeholder="Add a note for guests (optional)" value={reason} onChange={(e) => setReason(e.target.value)} />
        )}
        <div className="mg-dialog-actions">
          <button type="button" className="pro-btn pro-btn-secondary" onClick={onClose} disabled={busy}>Keep it</button>
          <button type="button" className={`pro-btn ${state.danger ? "mg-btn-danger" : "pro-btn-primary"}`} onClick={go} disabled={busy}>
            {busy && <Loader2 size={15} className="mg-spin" />} {state.confirm}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ───────────────────────── people picker ───────────────────────── */
function PeoplePicker({ selected, onChange, exclude = [] }) {
  const { user } = useAuth();
  const [q, setQ] = useState("");
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const skip = useMemo(() => new Set([String(user?._id), ...exclude.map(String), ...selected.map((p) => String(p._id))]), [user, exclude, selected]);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) { setResults([]); return undefined; }
    let alive = true;
    setLoading(true);
    const t = setTimeout(() => {
      meetingsApi.searchPeople(term)
        .then((list) => alive && setResults(list))
        .catch(() => alive && setResults([]))
        .finally(() => alive && setLoading(false));
    }, 250);
    return () => { alive = false; clearTimeout(t); };
  }, [q]);

  const visible = results.filter((p) => !skip.has(String(p._id)));
  return (
    <div className="mg-picker">
      {selected.length > 0 && (
        <div className="mg-chips">
          {selected.map((p) => (
            <span key={p._id} className="mg-chip">
              <ProfileAvatar user={p} size={22} />
              {p.name}
              <button type="button" onClick={() => onChange(selected.filter((x) => x._id !== p._id))} aria-label={`Remove ${p.name}`}><X size={13} /></button>
            </span>
          ))}
        </div>
      )}
      <div className="mg-search">
        <Search size={16} />
        <input className="mg-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search people by name or username" aria-label="Search people to invite" />
        {loading && <Loader2 size={15} className="mg-spin" />}
      </div>
      {q.trim().length >= 2 && !loading && (
        <ul className="mg-results">
          {visible.length === 0 ? (
            <li className="mg-empty-row">No one found</li>
          ) : visible.map((p) => (
            <li key={p._id}>
              <button type="button" onClick={() => { onChange([...selected, p]); setQ(""); }}>
                <ProfileAvatar user={p} size={32} />
                <span><b>{p.name}</b><small>@{p.username}</small></span>
                <UserPlus size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ───────────────────────── create / edit form ───────────────────────── */
function MeetingForm({ meeting, onClose, onSaved }) {
  const editing = Boolean(meeting);
  const start = editing ? new Date(meeting.startAt) : nextSlot();
  const [f, setF] = useState({
    title: meeting?.title || "",
    description: meeting?.description || "",
    date: toDateInput(start),
    time: toTimeInput(start),
    durationMin: meeting?.durationMin || 60,
    access: meeting?.access || "private",
    waitingRoom: meeting?.waitingRoom ?? true,
  });
  const [people, setPeople] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const keyRef = useRef(newKey());

  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e?.target ? (e.target.type === "checkbox" ? e.target.checked : e.target.value) : e }));

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    const title = f.title.trim();
    if (!title) return setError("Give the meeting a title");
    const startAt = new Date(`${f.date}T${f.time}`);
    if (Number.isNaN(startAt.getTime())) return setError("Choose a valid date and time");
    if (startAt.getTime() < Date.now() - 5 * 60000) return setError("The start time is in the past");
    setBusy(true);
    try {
      const body = { title, description: f.description.trim(), startAt: startAt.toISOString(), durationMin: Number(f.durationMin), access: f.access, waitingRoom: f.waitingRoom };
      if (editing) {
        const updated = await meetingsApi.update(meeting._id, body);
        toast.success("Meeting updated — guests were notified");
        onSaved(updated);
      } else {
        const res = await meetingsApi.create({ ...body, inviteeIds: people.map((p) => p._id), clientKey: keyRef.current });
        const skipped = res.skipped?.length || 0;
        toast.success(skipped ? `Meeting created · ${skipped} ${skipped === 1 ? "person" : "people"} couldn’t be invited` : "Meeting created");
        onSaved(res.meeting);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mg-back" onClick={onClose}>
      <form className="mg-sheet" onSubmit={submit} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={editing ? "Edit meeting" : "New meeting"}>
        <header className="mg-sheet-head">
          <h2>{editing ? "Edit meeting" : "Schedule a meeting"}</h2>
          <button type="button" className="mg-icon" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </header>
        <div className="mg-sheet-body">
          <label className="mg-field">
            <span>Title</span>
            <input className="mg-input" value={f.title} onChange={set("title")} maxLength={120} placeholder="e.g. Youth leaders’ planning" autoFocus required />
          </label>
          <label className="mg-field">
            <span>Description <em>optional</em></span>
            <textarea className="mg-input" rows={3} value={f.description} onChange={set("description")} maxLength={1000} placeholder="What’s it about? Agenda, what to prepare…" />
          </label>
          <div className="mg-row3">
            <label className="mg-field"><span>Date</span><input className="mg-input" type="date" value={f.date} min={toDateInput(new Date())} onChange={set("date")} required /></label>
            <label className="mg-field"><span>Start time</span><input className="mg-input" type="time" value={f.time} onChange={set("time")} required /></label>
            <label className="mg-field">
              <span>Duration</span>
              <select className="mg-input" value={f.durationMin} onChange={set("durationMin")}>
                {DURATIONS.map((d) => <option key={d} value={d}>{formatDuration(d)}</option>)}
              </select>
            </label>
          </div>
          <fieldset className="mg-field">
            <span>Who can join</span>
            <div className="mg-choice">
              <label className={f.access === "private" ? "is-on" : ""}>
                <input type="radio" name="access" value="private" checked={f.access === "private"} onChange={set("access")} />
                <Lock size={16} /><b>Invited people only</b><small>Only people you invite can join.</small>
              </label>
              <label className={f.access === "link" ? "is-on" : ""}>
                <input type="radio" name="access" value="link" checked={f.access === "link"} onChange={set("access")} />
                <Link2 size={16} /><b>Anyone with the link</b><small>Signed-in members with the link can ask to join.</small>
              </label>
            </div>
          </fieldset>
          {f.access === "link" && (
            <label className="mg-toggle">
              <input type="checkbox" checked={f.waitingRoom} onChange={set("waitingRoom")} />
              <span><b>Waiting room</b><small>People who aren’t invited wait until a host lets them in.</small></span>
            </label>
          )}
          {!editing && (
            <div className="mg-field">
              <span>Invite people <em>optional</em></span>
              <PeoplePicker selected={people} onChange={setPeople} />
            </div>
          )}
          {error && <p className="mg-error" role="alert">{error}</p>}
        </div>
        <footer className="mg-sheet-foot">
          <button type="button" className="pro-btn pro-btn-secondary" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="pro-btn pro-btn-primary" disabled={busy}>
            {busy && <Loader2 size={15} className="mg-spin" />} {editing ? "Save changes" : people.length ? `Schedule & invite ${people.length}` : "Schedule meeting"}
          </button>
        </footer>
      </form>
    </div>
  );
}

/* ───────────────────────── manage drawer ───────────────────────── */
const INVITE_LABEL = { accepted: "Going", declined: "Declined", pending: "No response" };

function ManageDrawer({ meeting: initial, onClose, onChanged, onConfirm }) {
  const [meeting, setMeeting] = useState(initial);
  const [adding, setAdding] = useState([]);
  const [busy, setBusy] = useState(false);
  const [copied, copy] = useCopy();
  const isHost = meeting.isHost;
  const update = (m) => { setMeeting(m); onChanged(m); };
  const run = async (fn, ok) => {
    try {
      update(await fn());
      if (ok) toast.success(ok);
    } catch (e) {
      toast.error(e.message);
    }
  };
  const coHostIds = new Set((meeting.coHosts || []).map((c) => String(c._id || c)));
  const groups = ["accepted", "pending", "declined"].map((s) => ({ s, list: (meeting.invites || []).filter((i) => i.status === s) }));

  const sendInvites = async () => {
    setBusy(true);
    try {
      const res = await meetingsApi.invite(meeting._id, adding.map((p) => p._id));
      update(res.meeting);
      setAdding([]);
      const skipped = res.skipped?.length || 0;
      toast.success(`Invited ${res.added}${skipped ? ` · ${skipped} skipped (already invited, removed or blocked)` : ""}`);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mg-back" onClick={onClose}>
      <aside className="mg-drawer" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Manage meeting">
        <header className="mg-sheet-head">
          <div style={{ minWidth: 0 }}>
            <h2>{meeting.title}</h2>
            <p className="mg-sub">{formatWhen(meeting.startAt)} · {formatDuration(meeting.durationMin)}</p>
          </div>
          <button type="button" className="mg-icon" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </header>
        <div className="mg-sheet-body">
          <div className="mg-linkbox">
            <Link2 size={16} />
            <span>{meetingLink(meeting.code).replace(/^https?:\/\//, "")}</span>
            <button type="button" className="pro-btn pro-btn-secondary pro-btn-sm" onClick={() => copy(meetingLink(meeting.code), "link")}>
              {copied === "link" ? <Check size={14} /> : <Copy size={14} />} {copied === "link" ? "Copied" : "Copy"}
            </button>
          </div>

          <section className="mg-section">
            <h3>Invite people</h3>
            <PeoplePicker selected={adding} onChange={setAdding} exclude={[...(meeting.invites || []).map((i) => i.user._id), ...(meeting.removedUsers || []).map((u) => u._id), meeting.host._id]} />
            {adding.length > 0 && (
              <button type="button" className="pro-btn pro-btn-primary" onClick={sendInvites} disabled={busy} style={{ marginTop: 10 }}>
                {busy && <Loader2 size={15} className="mg-spin" />} Send {adding.length} invitation{adding.length === 1 ? "" : "s"}
              </button>
            )}
          </section>

          <section className="mg-section">
            <h3>Guests · {(meeting.invites || []).length + 1}</h3>
            <ul className="mg-guests">
              <li>
                <ProfileAvatar user={meeting.host} size={36} />
                <span className="mg-guest-name"><b>{meeting.host.name}</b><small>Host</small></span>
              </li>
              {groups.map(({ s, list }) => list.map((inv) => {
                const id = String(inv.user._id);
                const co = coHostIds.has(id);
                return (
                  <li key={id}>
                    <ProfileAvatar user={inv.user} size={36} />
                    <span className="mg-guest-name">
                      <b>{inv.user.name}</b>
                      <small className={`is-${s}`}>{co ? "Co-host · " : ""}{INVITE_LABEL[s]}</small>
                    </span>
                    <span className="mg-guest-actions">
                      {isHost && (co ? (
                        <button type="button" className="mg-icon" title="Remove co-host" aria-label={`Remove ${inv.user.name} as co-host`} onClick={() => run(() => meetingsApi.setRole(meeting._id, id, "participant"), "Co-host removed")}><ShieldMinus size={16} /></button>
                      ) : (
                        <button type="button" className="mg-icon" title="Make co-host" aria-label={`Make ${inv.user.name} a co-host`} onClick={() => run(() => meetingsApi.setRole(meeting._id, id, "cohost"), `${inv.user.name} is now a co-host`)}><ShieldPlus size={16} /></button>
                      ))}
                      <button type="button" className="mg-icon" title="Withdraw invitation" aria-label={`Withdraw ${inv.user.name}'s invitation`} onClick={() => onConfirm({
                        title: `Withdraw ${inv.user.name}’s invitation?`,
                        text: "They’ll no longer see this meeting. You can invite them again later.",
                        confirm: "Withdraw",
                        onConfirm: async () => update(await meetingsApi.withdraw(meeting._id, id)),
                      })}><Undo2 size={16} /></button>
                      {(isHost || !co) && (
                        <button type="button" className="mg-icon is-danger" title="Remove and block from this meeting" aria-label={`Remove ${inv.user.name}`} onClick={() => onConfirm({
                          title: `Remove ${inv.user.name}?`,
                          text: "They’ll be removed and can’t rejoin this meeting with the link or an invitation.",
                          confirm: "Remove",
                          danger: true,
                          onConfirm: async () => update(await meetingsApi.removePerson(meeting._id, id)),
                        })}><UserX size={16} /></button>
                      )}
                    </span>
                  </li>
                );
              }))}
            </ul>
            {!meeting.invites?.length && <p className="mg-note">No one invited yet.</p>}
          </section>

          {meeting.removedUsers?.length > 0 && (
            <section className="mg-section">
              <h3>Removed · {meeting.removedUsers.length}</h3>
              <ul className="mg-guests">
                {meeting.removedUsers.map((u) => (
                  <li key={u._id}>
                    <ProfileAvatar user={u} size={32} />
                    <span className="mg-guest-name"><b>{u.name}</b><small>Can’t join</small></span>
                    <button type="button" className="pro-btn pro-btn-secondary pro-btn-sm" onClick={() => run(() => meetingsApi.unban(meeting._id, u._id), `${u.name} can be invited again`)}>Allow again</button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </aside>
    </div>
  );
}

/* ───────────────────────── a meeting card ───────────────────────── */
function MeetingCard({ m, onJoin, onEdit, onManage, onChanged, onConfirm, onRemoved }) {
  const [copied, copy] = useCopy();
  const [menu, setMenu] = useState(false);
  const [answering, setAnswering] = useState(null);
  const d = new Date(m.startAt);
  const end = new Date(m.endsAt);
  const open = m.status === "scheduled" || m.status === "live";
  const startsSoon = d.getTime() - Date.now() < 15 * 60000;
  const canJoin = m.status === "live" || (open && (m.canManage || startsSoon));
  const pending = m.myInvite?.status === "pending";

  const answer = async (response) => {
    setAnswering(response);
    try {
      onChanged(await meetingsApi.respond(m._id, response));
      toast.success(response === "accepted" ? "You’re going — we’ll remind you when it starts" : "Invitation declined");
    } catch (e) {
      toast.error(e.message);
    } finally {
      setAnswering(null);
    }
  };

  return (
    <article className={`mg-card is-${m.status}`}>
      <div className="mg-date" aria-hidden="true">
        <span>{d.toLocaleDateString(undefined, { month: "short" })}</span>
        <b>{d.getDate()}</b>
      </div>
      <div className="mg-card-main">
        <div className="mg-card-top">
          <span className={`mg-status is-${m.status}`}>{m.status === "live" && <Radio size={12} />} {STATUS_LABEL[m.status]}</span>
          {m.access === "private" ? <span className="mg-tag"><Lock size={12} /> Invite only</span> : <span className="mg-tag"><Link2 size={12} /> Link</span>}
          {m.myRole === "cohost" && <span className="mg-tag">Co-host</span>}
        </div>
        <h3 className="mg-title">{m.title}</h3>
        <p className="mg-meta">
          <Clock size={14} /> {formatWhen(d)} – {end.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}
          <span className="mg-dot">·</span>
          <ProfileAvatar user={m.host} size={18} /> {m.isHost ? "You’re hosting" : `Hosted by ${m.host?.name}`}
        </p>
        {m.description && <p className="mg-desc">{m.description}</p>}
        {m.status === "cancelled" && m.cancelReason && <p className="mg-desc">Cancelled: {m.cancelReason}</p>}
        <div className="mg-card-foot">
          {m.canManage ? (
            <span className="mg-rsvp"><Users size={14} /> {m.counts.accepted} going · {m.counts.pending} waiting · {m.counts.declined} declined</span>
          ) : m.myInvite ? (
            <span className={`mg-rsvp is-${m.myInvite.status}`}>{m.myInvite.status === "accepted" ? "You’re going" : m.myInvite.status === "declined" ? "You declined" : "You’re invited"}</span>
          ) : <span />}
          {m.live && <span className="mg-rsvp is-live"><Radio size={13} /> {m.live.count} in the meeting now</span>}
        </div>
      </div>

      <div className="mg-card-actions">
        {pending && open && (
          <>
            <button type="button" className="pro-btn pro-btn-secondary pro-btn-sm" onClick={() => answer("declined")} disabled={!!answering}>Decline</button>
            <button type="button" className="pro-btn pro-btn-primary pro-btn-sm" onClick={() => answer("accepted")} disabled={!!answering}>Accept</button>
          </>
        )}
        {canJoin && (
          <button type="button" className="pro-btn pro-btn-primary" onClick={() => onJoin(m)}>
            <Video size={16} /> {m.status === "live" ? "Join now" : m.canManage ? "Start" : "Join"}
          </button>
        )}
        {open && !pending && (
          <button type="button" className="mg-icon" onClick={() => copy(meetingLink(m.code), m._id)} title="Copy link" aria-label="Copy meeting link">
            {copied === m._id ? <Check size={17} /> : <Copy size={17} />}
          </button>
        )}
        {(m.canManage || (m.myInvite && open && !pending)) && (
          <div className="mg-anchor">
            <button type="button" className="mg-icon" onClick={() => setMenu((o) => !o)} aria-label="More actions" aria-expanded={menu}><MoreHorizontal size={18} /></button>
            {menu && (
              <div className="mg-menu" role="menu" onMouseLeave={() => setMenu(false)}>
                {m.canManage && open && <button type="button" role="menuitem" onClick={() => { setMenu(false); onManage(m); }}><UserPlus size={15} /> Guests & invitations</button>}
                {m.canManage && open && <button type="button" role="menuitem" onClick={() => { setMenu(false); onEdit(m); }}><Pencil size={15} /> Edit details</button>}
                {m.myInvite && open && m.myInvite.status === "accepted" && <button type="button" role="menuitem" onClick={() => { setMenu(false); answer("declined"); }}><CalendarX size={15} /> I can’t make it</button>}
                {m.myInvite && open && m.myInvite.status === "declined" && <button type="button" role="menuitem" onClick={() => { setMenu(false); answer("accepted"); }}><Check size={15} /> I’ll be there after all</button>}
                {m.isHost && open && (
                  <button type="button" role="menuitem" className="is-danger" onClick={() => { setMenu(false); onConfirm({
                    title: "Cancel this meeting?",
                    text: "Everyone invited will be notified. The meeting stays in your Past tab.",
                    confirm: "Cancel meeting",
                    danger: true,
                    withReason: true,
                    onConfirm: async (reason) => { onChanged(await meetingsApi.cancel(m._id, reason)); toast.success("Meeting cancelled"); },
                  }); }}><CalendarX size={15} /> Cancel meeting</button>
                )}
                {m.isHost && (
                  <button type="button" role="menuitem" className="is-danger" onClick={() => { setMenu(false); onConfirm({
                    title: "Delete this meeting?",
                    text: open ? "It will be cancelled for everyone and removed permanently." : "It will be removed from everyone’s history.",
                    confirm: "Delete",
                    danger: true,
                    onConfirm: async () => { await meetingsApi.remove(m._id); onRemoved(m._id); toast.success("Meeting deleted"); },
                  }); }}><Trash2 size={15} /> Delete</button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </article>
  );
}

/* ───────────────────────── page ───────────────────────── */
export default function Meetings() {
  const [params, setParams] = useSearchParams();
  const tab = TABS.some((t) => t.id === params.get("tab")) ? params.get("tab") : "upcoming";
  const { socket } = useSocket() || {};
  const meet = useMeet();
  const navigate = useNavigate();
  const [lists, setLists] = useState({});
  const [error, setError] = useState("");
  const [form, setForm] = useState(null); // null | "new" | meeting
  const [manage, setManage] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [inviteCount, setInviteCount] = useState(0);

  const load = useCallback(async (which = tab) => {
    setError("");
    try {
      const list = await meetingsApi.list(which);
      setLists((l) => ({ ...l, [which]: list }));
      if (which === "invites") setInviteCount(list.filter((x) => x.myInvite?.status === "pending").length);
    } catch (e) {
      setError(e.message);
      setLists((l) => ({ ...l, [which]: l[which] || [] }));
    }
  }, [tab]);

  useEffect(() => { load(tab); }, [tab, load]);
  useEffect(() => { if (tab !== "invites") meetingsApi.list("invites").then((l) => setInviteCount(l.filter((x) => x.myInvite?.status === "pending").length)).catch(() => {}); }, [tab]);

  // Live: someone invited you, accepted, cancelled, or a meeting went live.
  useEffect(() => {
    if (!socket) return undefined;
    let t;
    const onChange = () => { clearTimeout(t); t = setTimeout(() => { load(tab); if (tab !== "invites") load("invites"); }, 250); };
    socket.on("meetings:changed", onChange);
    return () => { clearTimeout(t); socket.off("meetings:changed", onChange); };
  }, [socket, tab, load]);

  const replace = (m) => setLists((l) => Object.fromEntries(Object.entries(l).map(([k, v]) => [k, v.map((x) => (x._id === m._id ? m : x))])));
  const drop = (id) => setLists((l) => Object.fromEntries(Object.entries(l).map(([k, v]) => [k, v.filter((x) => x._id !== id)])));

  const join = (m) => meet?.openMeeting(m.roomId, { groupName: m.title, video: true, code: m.code, meetingId: m._id });

  const startNow = async () => {
    try {
      const res = await meetingsApi.create({ title: "Instant meeting", startNow: true, durationMin: 60, access: "link", waitingRoom: true, clientKey: newKey() });
      setLists((l) => ({ ...l, upcoming: [res.meeting, ...(l.upcoming || [])] }));
      join(res.meeting);
    } catch (e) {
      toast.error(e.message);
    }
  };

  const items = lists[tab];
  const sorted = useMemo(() => {
    if (!items) return null;
    if (tab !== "upcoming") return items;
    return [...items].sort((a, b) => (a.status === "live" ? -1 : 0) - (b.status === "live" ? -1 : 0) || new Date(a.startAt) - new Date(b.startAt));
  }, [items, tab]);

  return (
    <div className="mg-page">
      <div className="mg-wrap">
        <header className="mg-head">
          <div>
            <h1>Meetings</h1>
            <p>Schedule video meetings, invite people, and join when it’s time.</p>
          </div>
          <div className="mg-head-actions">
            <button type="button" className="pro-btn pro-btn-secondary" onClick={startNow}><Video size={16} /> Start now</button>
            <button type="button" className="pro-btn pro-btn-primary" onClick={() => setForm("new")}><CalendarPlus size={16} /> Schedule</button>
          </div>
        </header>

        <nav className="mg-tabs" role="tablist">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setParams({ tab: id }, { replace: true })}>
              <Icon size={16} /> {label}
              {id === "invites" && inviteCount > 0 && <span className="mg-badge">{inviteCount}</span>}
            </button>
          ))}
        </nav>

        {error && <p className="mg-error" role="alert">{error} <button type="button" className="mg-retry" onClick={() => load(tab)}>Try again</button></p>}

        {sorted === null || sorted === undefined ? (
          <div className="mg-list">{[0, 1, 2].map((i) => <div key={i} className="mg-skel" />)}</div>
        ) : sorted.length === 0 ? (
          <div className="mg-empty">
            {tab === "upcoming" ? <CalendarDays size={30} /> : tab === "invites" ? <Inbox size={30} /> : <History size={30} />}
            <h2>{tab === "upcoming" ? "Nothing scheduled" : tab === "invites" ? "No invitations" : "No past meetings"}</h2>
            <p>{tab === "upcoming" ? "Schedule a meeting or start one right now." : tab === "invites" ? "When someone invites you to a meeting, it shows up here." : "Meetings that ended or were cancelled appear here."}</p>
            {tab === "upcoming" && <button type="button" className="pro-btn pro-btn-primary" onClick={() => setForm("new")}><CalendarPlus size={16} /> Schedule a meeting</button>}
          </div>
        ) : (
          <div className="mg-list">
            {sorted.map((m) => (
              <MeetingCard
                key={m._id}
                m={m}
                onJoin={join}
                onEdit={(x) => setForm(x)}
                onManage={(x) => setManage(x)}
                onChanged={replace}
                onConfirm={setConfirm}
                onRemoved={drop}
              />
            ))}
          </div>
        )}
      </div>

      {form && (
        <MeetingForm
          meeting={form === "new" ? null : form}
          onClose={() => setForm(null)}
          onSaved={(m) => {
            setForm(null);
            if (form === "new") { setLists((l) => ({ ...l, upcoming: [m, ...(l.upcoming || []).filter((x) => x._id !== m._id)] })); if (tab !== "upcoming") navigate("/meetings?tab=upcoming"); }
            else replace(m);
          }}
        />
      )}
      {manage && <ManageDrawer meeting={manage} onClose={() => setManage(null)} onChanged={replace} onConfirm={setConfirm} />}
      <Confirm state={confirm} onClose={() => setConfirm(null)} />
    </div>
  );
}
