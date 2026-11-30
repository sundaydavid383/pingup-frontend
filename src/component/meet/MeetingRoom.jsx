// MeetingRoom — lobby, waiting room, in-call screen and "ended" screen for
// group calls and scheduled meetings (state lives in MeetContext).
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Mic, MicOff, Video, VideoOff, MonitorUp, MonitorX, Hand, PhoneOff, Users, MessageSquare,
  SmilePlus, X, Loader2, ShieldCheck, BellRing, MoreVertical, Info, Copy, Check, UserX, Flag,
  Ban, Crown, ShieldPlus, ShieldMinus, VolumeX, DoorOpen, Clock, CalendarX, LogOut, MoreHorizontal,
  LayoutGrid, User, Focus,
} from "lucide-react";
import toast from "react-hot-toast";
import { useMeet, screenShareSupported } from "../../context/MeetContext";
import { useAuth } from "../../context/AuthContext";
import { useGroups, groupsApi } from "../../context/GroupsContext";
import { useExclusiveOverlay } from "../../context/OverlayContext";
import axiosBase from "../../utils/axiosBase";
import ProfileAvatar from "../shared/ProfileAvatar";
import GroupChat from "../groups/GroupChat";
import "../../styles/meet.css";

const EMOJIS = ["👍", "❤️", "🙏", "👏", "😂", "🎉"];
const ROLE_LABEL = { host: "Host", cohost: "Co-host" };

/* ───────────────────────────── media elements ───────────────────────────── */

function VideoEl({ stream, mirrored, muted = true, contain }) {
  const ref = useRef(null);
  useEffect(() => {
    if (ref.current && ref.current.srcObject !== stream) ref.current.srcObject = stream || null;
  }, [stream]);
  return <video ref={ref} autoPlay playsInline muted={muted} className={`mt-video${mirrored ? " is-mirrored" : ""}${contain ? " is-contain" : ""}`} />;
}

function AudioEl({ stream }) {
  const ref = useRef(null);
  useEffect(() => {
    if (ref.current && ref.current.srcObject !== stream) {
      ref.current.srcObject = stream || null;
      ref.current.play?.().catch(() => {});
    }
  }, [stream]);
  return <audio ref={ref} autoPlay />;
}

function useElapsed(since) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!since) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [since]);
  if (!since) return "";
  const s = Math.max(0, Math.floor((now - since) / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`;
}

/**
 * Best tile size so N tiles fill the stage with nobody cut off — the same idea
 * as Google Meet's auto layout. Portrait stages (phones) use portrait tiles.
 */
function useFitGrid(count) {
  const ref = useRef(null);
  const [size, setSize] = useState({ w: 320, h: 180 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const GAP = 10;
    const fit = () => {
      const W = el.clientWidth;
      const H = el.clientHeight;
      if (!W || !H) return;
      const aspect = W < H && count > 1 ? 3 / 4 : 16 / 9;
      let best = { w: 0, h: 0 };
      for (let cols = 1; cols <= count; cols++) {
        const rows = Math.ceil(count / cols);
        const w = Math.min((W - (cols - 1) * GAP) / cols, ((H - (rows - 1) * GAP) / rows) * aspect);
        if (w > best.w) best = { w, h: w / aspect };
      }
      setSize({ w: Math.floor(best.w), h: Math.floor(best.h) });
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [count]);
  return [ref, size];
}

/* ───────────────────────────── small UI pieces ──────────────────────────── */

function Popover({ open, onClose, children, className = "" }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e) => { if (ref.current && !ref.current.contains(e.target)) onClose(); };
    const onKey = (e) => e.key === "Escape" && onClose();
    setTimeout(() => document.addEventListener("pointerdown", onDown), 0);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);
  if (!open) return null;
  return <div ref={ref} className={`mt-pop ${className}`} role="menu">{children}</div>;
}

function Confirm({ state, onClose }) {
  const [busy, setBusy] = useState(false);
  if (!state) return null;
  const go = async () => {
    setBusy(true);
    try { await state.onConfirm(); } finally { setBusy(false); onClose(); }
  };
  return (
    <div className="mt-modal-back" onClick={onClose}>
      <div className="mt-modal" role="alertdialog" aria-modal="true" aria-label={state.title} onClick={(e) => e.stopPropagation()}>
        <h3>{state.title}</h3>
        {state.text && <p>{state.text}</p>}
        <div className="mt-modal-actions">
          <button type="button" className="mt-btn mt-btn-ghost" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="button" className={`mt-btn ${state.danger ? "mt-btn-danger" : "mt-btn-primary"}`} onClick={go} disabled={busy}>
            {busy ? <Loader2 size={15} className="mt-spin" /> : null} {state.confirm || "Confirm"}
          </button>
        </div>
      </div>
    </div>
  );
}

function ReportDialog({ target, onClose }) {
  const m = useMeet();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  if (!target) return null;
  const send = async () => {
    if (!reason.trim()) return;
    setBusy(true);
    try {
      if (m.session?.isMeeting) {
        await axiosBase.post(`/api/meetings/${m.session.meetingId}/report`, { userId: target.userId, reason });
      } else if (target.userId) {
        await axiosBase.post(`/api/user/report/${target.userId}`, { reason: `[Group call] ${reason}` });
      }
      toast.success("Thanks — our moderators will review this");
      onClose();
    } catch (e) {
      toast.error(e.response?.data?.message || "Couldn't send the report");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mt-modal-back" onClick={onClose}>
      <div className="mt-modal" role="dialog" aria-modal="true" aria-label="Report" onClick={(e) => e.stopPropagation()}>
        <h3>{target.userId ? `Report ${target.name}` : "Report this meeting"}</h3>
        <p>Tell us what happened. Hosts and the person you report won’t see who sent it.</p>
        <textarea className="mt-input" rows={4} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Sharing inappropriate content, harassment…" autoFocus />
        <div className="mt-modal-actions">
          <button type="button" className="mt-btn mt-btn-ghost" onClick={onClose}>Cancel</button>
          <button type="button" className="mt-btn mt-btn-danger" onClick={send} disabled={busy || !reason.trim()}>
            {busy ? <Loader2 size={15} className="mt-spin" /> : <Flag size={15} />} Send report
          </button>
        </div>
      </div>
    </div>
  );
}

/** ⋮ menu on a person (tile or people list). */
function PersonMenu({ person, onClose, onConfirm, onReport }) {
  const m = useMeet();
  const iAmHost = m.myRole === "host";
  const canModerate = m.isHost && person.role !== "host" && !(person.role === "cohost" && !iAmHost);
  const act = async (action) => { onClose(); await m.hostAction(action, person.socketId); };
  const block = () => {
    onClose();
    onConfirm({
      title: `Block ${person.name}?`,
      text: "They won’t be able to message you, call you, or join meetings you host. You can unblock them from their profile.",
      confirm: "Block",
      danger: true,
      onConfirm: async () => {
        try {
          await axiosBase.post(`/api/user/block/${person.userId}`, {});
          toast.success(`${person.name} is blocked`);
          if (canModerate) await m.hostAction("remove", person.socketId);
        } catch {
          toast.error("Couldn't block them");
        }
      },
    });
  };
  return (
    <>
      {canModerate && person.audio !== false && (
        <button type="button" role="menuitem" onClick={() => act("mute")}><MicOff size={16} /> Mute</button>
      )}
      {canModerate && person.hand && (
        <button type="button" role="menuitem" onClick={() => act("lower-hand")}><Hand size={16} /> Lower hand</button>
      )}
      {iAmHost && person.role === "participant" && (
        <button type="button" role="menuitem" onClick={() => act("make-cohost")}><ShieldPlus size={16} /> Make co-host</button>
      )}
      {iAmHost && person.role === "cohost" && (
        <button type="button" role="menuitem" onClick={() => act("remove-cohost")}><ShieldMinus size={16} /> Remove co-host</button>
      )}
      {canModerate && (
        <button
          type="button"
          role="menuitem"
          className="is-danger"
          onClick={() => {
            onClose();
            onConfirm({
              title: `Remove ${person.name}?`,
              text: m.session?.isMeeting
                ? "They’ll leave the meeting and won’t be able to rejoin with the link or their invitation."
                : "They’ll leave the call and can’t rejoin it.",
              confirm: "Remove",
              danger: true,
              onConfirm: () => m.hostAction("remove", person.socketId),
            });
          }}
        >
          <UserX size={16} /> Remove from {m.session?.isMeeting ? "meeting" : "call"}
        </button>
      )}
      {(canModerate || m.isHost) && <div className="mt-pop-sep" />}
      <button type="button" role="menuitem" onClick={() => { onClose(); onReport(person); }}><Flag size={16} /> Report</button>
      <button type="button" role="menuitem" onClick={block}><Ban size={16} /> Block</button>
    </>
  );
}

function Tile({ p, size, speaking, compact, handIndex, onConfirm, onReport, onFocus }) {
  const m = useMeet();
  const [menu, setMenu] = useState(false);
  const isSelf = p.id === "self";
  const info = p.info || {};
  const showVideo = isSelf ? !!(m.screenOn || m.videoOn) : !!(info.video || info.screen);
  const style = size ? { width: size.w, height: size.h } : undefined;
  return (
    <div
      className={`mt-tile${speaking ? " is-speaking" : ""}${compact ? " is-compact" : ""}${onFocus ? " is-focusable" : ""}`}
      style={style}
      onClick={onFocus ? () => onFocus(p.id) : undefined}
      role={onFocus ? "button" : undefined}
      tabIndex={onFocus ? 0 : undefined}
      onKeyDown={onFocus ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onFocus(p.id); } } : undefined}
      title={onFocus ? `Focus on ${isSelf ? "yourself" : info.name}` : undefined}
    >
      {showVideo && p.stream ? (
        <VideoEl stream={p.stream} mirrored={isSelf && !m.screenOn} contain={!!info.screen} />
      ) : (
        <div className="mt-tile-avatar">
          <ProfileAvatar
            user={{ _id: info.userId, name: info.name || "Guest", profilePicUrl: info.profilePicUrl, profilePicBackground: info.profilePicBackground }}
            size={compact ? 44 : Math.max(48, Math.min(112, Math.round((size?.h || 180) * 0.38)))}
          />
        </div>
      )}
      <div className="mt-tile-label">
        {info.audio === false && <MicOff size={13} className="mt-ico-muted" aria-label="Muted" />}
        <span>{isSelf ? "You" : info.name}{info.screen ? " · presenting" : ""}</span>
        {ROLE_LABEL[info.role] && <span className="mt-role">{ROLE_LABEL[info.role]}</span>}
      </div>
      {info.hand && (
        <span className="mt-hand" title="Hand raised">
          <Hand size={14} />{handIndex ? <b>{handIndex}</b> : null}
        </span>
      )}
      {p.state && p.state !== "connected" && !isSelf && (
        <span className="mt-conn">{p.state === "failed" ? "Reconnecting…" : "Connecting…"}</span>
      )}
      {!isSelf && (
        <div className="mt-tile-menu">
          <button type="button" className="mt-tile-menu-btn" onClick={(e) => { e.stopPropagation(); setMenu((o) => !o); }} aria-label={`Options for ${info.name}`}>
            <MoreVertical size={16} />
          </button>
          <Popover open={menu} onClose={() => setMenu(false)} className="mt-pop-tile">
            <PersonMenu person={{ ...info, socketId: p.id }} onClose={() => setMenu(false)} onConfirm={onConfirm} onReport={onReport} />
          </Popover>
        </div>
      )}
    </div>
  );
}

/* ───────────────────────────── side panels ──────────────────────────────── */

function WaitingSection() {
  const m = useMeet();
  if (!m.isHost || !m.waitingList.length) return null;
  return (
    <section className="mt-sec">
      <div className="mt-sec-head">
        <span>Waiting to join · {m.waitingList.length}</span>
        {m.waitingList.length > 1 && <button type="button" className="mt-link" onClick={() => m.hostAction("admit-all")}>Admit all</button>}
      </div>
      <ul className="mt-people">
        {m.waitingList.map((w) => (
          <li key={w.socketId}>
            <ProfileAvatar user={{ _id: w.userId, name: w.name, profilePicUrl: w.profilePicUrl, profilePicBackground: w.profilePicBackground }} size={34} />
            <span className="mt-people-name">{w.name}</span>
            <button type="button" className="mt-btn mt-btn-ghost mt-btn-xs" onClick={() => m.hostAction("deny", w.socketId)}>Deny</button>
            <button type="button" className="mt-btn mt-btn-primary mt-btn-xs" onClick={() => m.hostAction("admit", w.socketId)}>Admit</button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function PeoplePanel({ everyone, hands, onConfirm, onReport }) {
  const m = useMeet();
  const { user } = useAuth();
  const [members, setMembers] = useState(null);
  const [ringing, setRinging] = useState({});
  const [menuFor, setMenuFor] = useState(null);
  const isGroup = !m.session.isMeeting;

  useEffect(() => {
    if (!isGroup) return undefined;
    let alive = true;
    groupsApi.get(m.session.groupId).then((g) => alive && setMembers(g.members || [])).catch(() => alive && setMembers([]));
    return () => { alive = false; };
  }, [m.session.groupId, isGroup]);

  const here = new Set(everyone.map((p) => String(p.info?.userId || "")).filter(Boolean));
  const absent = (members || []).filter((x) => !here.has(String(x.user._id)) && String(x.user._id) !== String(user?._id));
  const ring = async (ids, key) => {
    setRinging((r) => ({ ...r, [key]: true }));
    await m.invite(ids);
    setTimeout(() => setRinging((r) => ({ ...r, [key]: false })), 30000);
  };

  return (
    <div className="mt-people-wrap">
      {m.isHost && everyone.length > 1 && (
        <button type="button" className="mt-btn mt-btn-ghost mt-btn-block" onClick={() => m.hostAction("mute-all")}>
          <VolumeX size={15} /> Mute everyone
        </button>
      )}
      <WaitingSection />

      {hands.length > 0 && (
        <section className="mt-sec">
          <div className="mt-sec-head"><span>Raised hands · {hands.length}</span></div>
          <ol className="mt-people">
            {hands.map((p, i) => (
              <li key={p.id}>
                <span className="mt-hand-num">{i + 1}</span>
                <ProfileAvatar user={{ _id: p.info?.userId, name: p.info?.name, profilePicUrl: p.info?.profilePicUrl, profilePicBackground: p.info?.profilePicBackground }} size={30} />
                <span className="mt-people-name">{p.id === "self" ? "You" : p.info?.name}</span>
                {m.isHost && p.id !== "self" && (
                  <button type="button" className="mt-btn mt-btn-ghost mt-btn-xs" onClick={() => m.hostAction("lower-hand", p.id)}>Lower</button>
                )}
              </li>
            ))}
          </ol>
        </section>
      )}

      <section className="mt-sec">
        <div className="mt-sec-head"><span>In the {m.session.isMeeting ? "meeting" : "call"} · {everyone.length}</span></div>
        <ul className="mt-people">
          {everyone.map((p) => (
            <li key={p.id}>
              <ProfileAvatar user={{ _id: p.info?.userId, name: p.info?.name || "Guest", profilePicUrl: p.info?.profilePicUrl, profilePicBackground: p.info?.profilePicBackground }} size={34} />
              <span className="mt-people-name">
                {p.id === "self" ? `${p.info.name} (You)` : p.info?.name}
                {ROLE_LABEL[p.info?.role] && <em>{ROLE_LABEL[p.info.role]}</em>}
              </span>
              <span className="mt-people-icons">
                {p.info?.hand && <Hand size={15} />}
                {p.info?.audio === false ? <MicOff size={15} /> : <Mic size={15} />}
              </span>
              {p.id !== "self" && (
                <span className="mt-people-more">
                  <button type="button" className="mt-icon-btn mt-icon-btn-sm" onClick={() => setMenuFor(menuFor === p.id ? null : p.id)} aria-label={`Options for ${p.info?.name}`}>
                    <MoreVertical size={16} />
                  </button>
                  <Popover open={menuFor === p.id} onClose={() => setMenuFor(null)} className="mt-pop-right">
                    <PersonMenu person={{ ...(p.info || {}), socketId: p.id }} onClose={() => setMenuFor(null)} onConfirm={onConfirm} onReport={onReport} />
                  </Popover>
                </span>
              )}
            </li>
          ))}
        </ul>
      </section>

      {isGroup && (
        <section className="mt-sec">
          <div className="mt-sec-head">
            <span>Invite to this call</span>
            {absent.length > 1 && (
              <button type="button" className="mt-link" onClick={() => ring(undefined, "all")} disabled={ringing.all}>
                <BellRing size={13} /> {ringing.all ? "Ringing…" : "Ring everyone"}
              </button>
            )}
          </div>
          {members === null ? (
            <div className="mt-note"><Loader2 size={14} className="mt-spin" /> Loading members…</div>
          ) : absent.length === 0 ? (
            <div className="mt-note">Everyone in the group is here.</div>
          ) : (
            <ul className="mt-people">
              {absent.map((x) => {
                const id = String(x.user._id);
                return (
                  <li key={id}>
                    <ProfileAvatar user={x.user} size={34} />
                    <span className="mt-people-name">{x.user.name || x.user.username}</span>
                    <button type="button" className="mt-btn mt-btn-ghost mt-btn-xs" onClick={() => ring([id], id)} disabled={ringing[id] || ringing.all} aria-label={`Ring ${x.user.name}`}>
                      <BellRing size={13} /> {ringing[id] || ringing.all ? "Ringing" : "Ring"}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}

function InfoPanel() {
  const m = useMeet();
  const [copied, setCopied] = useState(false);
  const link = m.session.code ? `${window.location.origin}/meet/${m.session.code}` : null;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error("Couldn't copy — select the link instead");
    }
  };
  return (
    <div className="mt-people-wrap">
      <section className="mt-sec">
        <div className="mt-sec-head"><span>{m.session.isMeeting ? "Meeting" : "Group call"}</span></div>
        <p className="mt-info-title">{m.session.groupName}</p>
        {link ? (
          <>
            <div className="mt-link-box">
              <span>{link.replace(/^https?:\/\//, "")}</span>
              <button type="button" className="mt-icon-btn mt-icon-btn-sm" onClick={copy} aria-label="Copy meeting link">
                {copied ? <Check size={16} /> : <Copy size={16} />}
              </button>
            </div>
            <p className="mt-note">Share this link with people you’ve invited. {m.isHost ? "Manage invitations from Meetings." : ""}</p>
          </>
        ) : (
          <p className="mt-note">Members of this group can join from the group chat.</p>
        )}
      </section>
      <section className="mt-sec">
        <div className="mt-sec-head"><span>Your role</span></div>
        <p className="mt-note">
          {m.myRole === "host" ? "You’re the host — you can admit people, mute, remove, make co-hosts and end the meeting for everyone."
            : m.myRole === "cohost" ? "You’re a co-host — you can admit people, mute and remove participants."
            : "You’re a participant."}
        </p>
      </section>
    </div>
  );
}

/* ───────────────────────────── screens ──────────────────────────────────── */

function Lobby() {
  const m = useMeet();
  const { groups } = useGroups();
  const group = groups.find((g) => g._id === m.session.groupId);
  const inCall = group?.meeting?.participants || [];
  const joining = m.session.stage === "joining";
  return (
    <div className="mt-lobby">
      <div className="mt-lobby-preview">
        <div className="mt-tile is-lobby">
          {m.videoOn && m.localStream?.getVideoTracks().length ? (
            <VideoEl stream={m.localStream} mirrored />
          ) : (
            <div className="mt-tile-avatar"><span className="mt-lobby-off">Camera is off</span></div>
          )}
          <div className="mt-lobby-controls">
            <button type="button" className={`mt-ctl${m.audioOn ? "" : " is-off"}`} onClick={m.toggleMic} aria-label={m.audioOn ? "Turn off microphone" : "Turn on microphone"}>
              {m.audioOn ? <Mic size={20} /> : <MicOff size={20} />}
            </button>
            <button type="button" className={`mt-ctl${m.videoOn ? "" : " is-off"}`} onClick={m.toggleCam} aria-label={m.videoOn ? "Turn off camera" : "Turn on camera"}>
              {m.videoOn ? <Video size={20} /> : <VideoOff size={20} />}
            </button>
          </div>
        </div>
        {m.mediaError && <p className="mt-error">{m.mediaError}</p>}
      </div>
      <div className="mt-lobby-side">
        <h2 className="mt-lobby-title">Ready to join?</h2>
        <p className="mt-lobby-group">{m.session.groupName}</p>
        <div className="mt-lobby-who">
          {inCall.length ? (
            <>
              <div className="mt-lobby-faces">
                {inCall.slice(0, 4).map((p) => (
                  <ProfileAvatar key={p.userId} user={{ _id: p.userId, name: p.name, profilePicUrl: p.profilePicUrl, profilePicBackground: p.profilePicBackground }} size={30} />
                ))}
              </div>
              <span>{inCall.map((p) => p.name).slice(0, 3).join(", ")}{inCall.length > 3 ? ` and ${inCall.length - 3} more` : ""} {inCall.length === 1 ? "is" : "are"} here</span>
            </>
          ) : (
            <span>{m.session.isMeeting ? "Check your camera and mic, then join." : "No one else is here yet. Members will be told you started a call."}</span>
          )}
        </div>
        <div className="mt-lobby-actions">
          <button type="button" className="mt-join" onClick={m.join} disabled={joining || m.preparing}>
            {m.preparing ? <><Loader2 size={16} className="mt-spin" /> Starting camera…</>
              : joining ? <><Loader2 size={16} className="mt-spin" /> Joining…</>
              : m.session.isMeeting ? "Join meeting" : inCall.length ? "Join now" : "Start call"}
          </button>
          <button type="button" className="mt-cancel" onClick={m.leave} disabled={joining}>Cancel</button>
        </div>
        <p className="mt-lobby-note">
          <ShieldCheck size={14} /> {m.session.isMeeting ? "Only people the host allows can join." : "Only members of this group can join."}
        </p>
      </div>
    </div>
  );
}

function WaitingScreen() {
  const m = useMeet();
  return (
    <div className="mt-state">
      <div className="mt-state-card">
        <div className="mt-state-preview">
          {m.videoOn && m.localStream?.getVideoTracks().length ? <VideoEl stream={m.localStream} mirrored /> : <div className="mt-tile-avatar"><span className="mt-lobby-off">Camera is off</span></div>}
        </div>
        <div className="mt-state-icon is-wait"><DoorOpen size={22} /></div>
        <h2>Asking to join…</h2>
        <p>
          {m.session.hostsPresent
            ? "You’ll join as soon as someone in the meeting lets you in."
            : "The host hasn’t arrived yet. You’ll be let in once they join."}
        </p>
        <p className="mt-state-title">{m.session.groupName}</p>
        <div className="mt-state-actions">
          <button type="button" className="mt-btn mt-btn-ghost" onClick={m.leave}>Cancel request</button>
        </div>
        <div className="mt-dots" aria-hidden="true"><span /><span /><span /></div>
      </div>
    </div>
  );
}

const ENDED = {
  HOST_ENDED: { icon: PhoneOff, title: "The host ended the meeting", text: "Thanks for joining." },
  REMOVED_LIVE: { icon: UserX, title: "You were removed", text: "A host removed you from this call." },
  REMOVED: { icon: UserX, title: "You were removed from this meeting", text: "You can’t rejoin it." },
  WITHDRAWN: { icon: CalendarX, title: "Your invitation was withdrawn", text: "The host removed your invitation to this meeting." },
  DENIED: { icon: DoorOpen, title: "You weren’t let in", text: "A host declined your request to join." },
  CANCELLED: { icon: CalendarX, title: "This meeting was cancelled", text: "The host cancelled it." },
  ENDED: { icon: Clock, title: "This meeting has ended", text: "" },
  DELETED: { icon: CalendarX, title: "This group was deleted", text: "" },
};

function EndedScreen() {
  const m = useMeet();
  const navigate = useNavigate();
  const info = ENDED[m.session.endReason] || { icon: Info, title: "You can’t join this", text: m.session.endMessage || "" };
  const Icon = info.icon;
  return (
    <div className="mt-state">
      <div className="mt-state-card">
        <div className="mt-state-icon"><Icon size={22} /></div>
        <h2>{info.title}</h2>
        {(info.text || m.session.endMessage) && <p>{info.text || m.session.endMessage}</p>}
        <p className="mt-state-title">{m.session.groupName}</p>
        <div className="mt-state-actions">
          {m.session.isMeeting && (
            <button type="button" className="mt-btn mt-btn-primary" onClick={() => { m.dismiss(); navigate("/meetings"); }}>Go to meetings</button>
          )}
          <button type="button" className="mt-btn mt-btn-ghost" onClick={m.dismiss}>Close</button>
        </div>
      </div>
    </div>
  );
}

/* ───────────────────────────── the call ─────────────────────────────────── */

function CallScreen() {
  const m = useMeet();
  const { user } = useAuth();
  const [panel, setPanel] = useState(null); // null | "people" | "chat" | "info"
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [confirm, setConfirm] = useState(null);
  const [report, setReport] = useState(null);
  // Layout: gallery (grid) | speaker (active speaker) | focus (pinned person).
  // A shared screen always overrides to the presentation spotlight.
  const [layout, setLayout] = useState("gallery");
  const [focusId, setFocusId] = useState(null);
  const elapsed = useElapsed(m.startedAt);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      if (emojiOpen) setEmojiOpen(false);
      else if (panel) setPanel(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [panel, emojiOpen]);

  const remote = useMemo(() => Object.entries(m.peers || {}).map(([id, p]) => ({ id, ...p })), [m.peers]);
  const self = {
    id: "self",
    info: {
      userId: user?._id, name: user?.name || "You", profilePicUrl: user?.profilePicUrl, profilePicBackground: user?.profilePicBackground,
      audio: m.audioOn, video: m.videoOn, screen: m.screenOn, hand: m.hand, role: m.myRole,
    },
    stream: m.localStream,
  };
  const everyone = [self, ...remote];
  const presenter = m.screenOn ? self : remote.find((p) => p.info?.screen);
  const count = everyone.length;
  const hands = everyone.filter((p) => p.info?.hand).sort((a, b) => (a.info.handAt || 0) - (b.info.handAt || 0));
  const handIndex = (p) => {
    const i = hands.findIndex((h) => h.id === p.id);
    return hands.length > 1 && i >= 0 ? i + 1 : null;
  };

  // Who fills the spotlight, if anyone. A presenter always wins; otherwise the
  // chosen layout decides (active speaker, or a pinned person in focus mode).
  const activeSpeaker = everyone.find((p) => m.speaking.has(p.id)) || null;
  const spotlight =
    presenter ||
    (layout === "speaker" ? (activeSpeaker || remote[0] || null)
      : layout === "focus" ? (everyone.find((p) => p.id === focusId) || activeSpeaker || remote[0] || null)
        : null);

  const [gridRef, tileSize] = useFitGrid(spotlight ? 1 : count);
  const openConfirm = useCallback((c) => setConfirm(c), []);
  const isMeeting = m.session.isMeeting;

  const tile = (p, compact) => (
    <Tile
      key={p.id}
      p={p}
      size={compact ? null : tileSize}
      speaking={m.speaking.has(p.id)}
      compact={compact}
      handIndex={handIndex(p)}
      onConfirm={openConfirm}
      onReport={setReport}
      onFocus={!compact && layout === "gallery" && !presenter ? (id) => { setFocusId(id); setLayout("focus"); } : undefined}
    />
  );

  const cycleLayout = () =>
    setLayout((cur) => (cur === "gallery" ? "speaker" : cur === "speaker" ? "focus" : "gallery"));
  const LAYOUT_LABEL = { gallery: "Gallery", speaker: "Speaker", focus: "Focus" };
  const LayoutIcon = layout === "gallery" ? LayoutGrid : layout === "speaker" ? User : Focus;

  const togglePanel = (name) => setPanel((cur) => (cur === name ? null : name));

  return (
    <div className="mt-root is-call" role="dialog" aria-modal="true" aria-label={`${isMeeting ? "Meeting" : "Call"}: ${m.session.groupName}`}>
      {remote.map((p) => <AudioEl key={`a-${p.id}`} stream={p.stream} />)}

      <header className="mt-top">
        <div className="mt-top-title">
          <strong>{m.session.groupName}</strong>
          <span>{elapsed} · {count} {count === 1 ? "person" : "people"}</span>
        </div>
        <div className="mt-top-right">
          {count > 1 && !presenter && (
            <button
              type="button"
              className="mt-layout-btn"
              onClick={cycleLayout}
              aria-label={`Layout: ${LAYOUT_LABEL[layout]}. Click to change.`}
              title={`Layout: ${LAYOUT_LABEL[layout]}`}
            >
              <LayoutIcon size={15} /> <span className="mt-layout-label">{LAYOUT_LABEL[layout]}</span>
            </button>
          )}
          {ROLE_LABEL[m.myRole] && <span className="mt-top-role"><Crown size={13} /> {ROLE_LABEL[m.myRole]}</span>}
        </div>
      </header>

      {/* Activity: who joined, left, raised a hand… */}
      <div className="mt-notices" aria-live="polite">
        {m.notices.map((n) => <div key={n.id} className={`mt-notice is-${n.kind}`}>{n.text}</div>)}
      </div>

      {m.isHost && m.waitingList.length > 0 && panel !== "people" && (
        <div className="mt-waiting-bar" role="status">
          <DoorOpen size={18} />
          <span>
            <b>{m.waitingList[0].name}</b>
            {m.waitingList.length > 1 ? ` and ${m.waitingList.length - 1} more want` : " wants"} to join
          </span>
          {m.waitingList.length === 1 ? (
            <>
              <button type="button" className="mt-btn mt-btn-ghost mt-btn-xs" onClick={() => m.hostAction("deny", m.waitingList[0].socketId)}>Deny</button>
              <button type="button" className="mt-btn mt-btn-primary mt-btn-xs" onClick={() => m.hostAction("admit", m.waitingList[0].socketId)}>Admit</button>
            </>
          ) : (
            <button type="button" className="mt-btn mt-btn-primary mt-btn-xs" onClick={() => setPanel("people")}>View all</button>
          )}
        </div>
      )}

      <div className={`mt-body${panel ? " has-panel" : ""}`}>
        <main className="mt-stage">
          {spotlight ? (
            <div className="mt-spotlight">
              <div className="mt-spot-main" ref={gridRef}>{tile(spotlight)}</div>
              <div className="mt-strip">{everyone.filter((p) => p !== spotlight).map((p) => tile(p, true))}</div>
            </div>
          ) : (
            <div className="mt-grid" ref={gridRef}>{everyone.map((p) => tile(p))}</div>
          )}
          {count === 1 && (
            <div className="mt-alone">
              <p>You’re the only one here.</p>
              <p className="mt-alone-sub">{isMeeting ? "Invited people can join with the meeting link." : "Group members were notified — they can join from the group chat."}</p>
            </div>
          )}
          <div className="mt-reactions" aria-hidden="true">
            {m.reactions.map((r) => (
              <span key={r.id} className="mt-float" style={{ left: `${r.x}%` }}>
                <span className="mt-float-emoji">{r.emoji}</span>
                {r.name && <span className="mt-float-name">{r.name}</span>}
              </span>
            ))}
          </div>
        </main>

        {panel && (
          <aside className="mt-panel" aria-label={panel}>
            <div className="mt-panel-head">
              <h3>{panel === "people" ? `People (${count})` : panel === "chat" ? "In-call messages" : "Meeting details"}</h3>
              <button type="button" className="mt-icon-btn" onClick={() => setPanel(null)} aria-label="Close panel"><X size={18} /></button>
            </div>
            {panel === "people" && <PeoplePanel everyone={everyone} hands={hands} onConfirm={openConfirm} onReport={setReport} />}
            {panel === "chat" && <div className="mt-chat"><GroupChat groupId={m.session.groupId} compact /></div>}
            {panel === "info" && <InfoPanel />}
          </aside>
        )}
      </div>

      <footer className="mt-bar">
        <div className="mt-bar-left">{elapsed}<span className="mt-bar-sep">|</span><span className="mt-bar-name">{m.session.groupName}</span></div>
        <div className="mt-bar-center">
          <button type="button" className={`mt-ctl${m.audioOn ? "" : " is-off"}`} onClick={m.toggleMic} aria-label={m.audioOn ? "Mute microphone" : "Unmute microphone"} title={m.audioOn ? "Mute" : "Unmute"}>
            {m.audioOn ? <Mic size={20} /> : <MicOff size={20} />}
          </button>
          <button type="button" className={`mt-ctl${m.videoOn ? "" : " is-off"}`} onClick={m.toggleCam} aria-label={m.videoOn ? "Turn off camera" : "Turn on camera"} title={m.videoOn ? "Camera off" : "Camera on"}>
            {m.videoOn ? <Video size={20} /> : <VideoOff size={20} />}
          </button>
          {screenShareSupported() && (
            <button type="button" className={`mt-ctl mt-hide-sm${m.screenOn ? " is-active" : ""}`} onClick={m.toggleScreen} aria-label={m.screenOn ? "Stop presenting" : "Present your screen"} title={m.screenOn ? "Stop presenting" : "Present screen"}>
              {m.screenOn ? <MonitorX size={20} /> : <MonitorUp size={20} />}
            </button>
          )}
          <button type="button" className={`mt-ctl${m.hand ? " is-active" : ""}`} onClick={m.toggleHand} aria-label={m.hand ? "Lower hand" : "Raise hand"} title={m.hand ? "Lower hand" : "Raise hand"}>
            <Hand size={20} />
          </button>
          <div className="mt-anchor">
            <button type="button" className={`mt-ctl${emojiOpen ? " is-active" : ""}`} onClick={() => setEmojiOpen((o) => !o)} aria-label="Send a reaction" title="React">
              <SmilePlus size={20} />
            </button>
            <Popover open={emojiOpen} onClose={() => setEmojiOpen(false)} className="mt-pop-up mt-emoji-pop">
              {EMOJIS.map((e) => (
                <button key={e} type="button" role="menuitem" onClick={() => { m.react(e); setEmojiOpen(false); }} aria-label={`React ${e}`}>{e}</button>
              ))}
            </Popover>
          </div>
          <div className="mt-anchor">
            <button type="button" className={`mt-ctl${moreOpen ? " is-active" : ""}`} onClick={() => setMoreOpen((o) => !o)} aria-label="More options" title="More">
              <MoreHorizontal size={20} />
            </button>
            <Popover open={moreOpen} onClose={() => setMoreOpen(false)} className="mt-pop-up">
              <button type="button" role="menuitem" onClick={() => { setMoreOpen(false); setPanel("info"); }}><Info size={16} /> Meeting details</button>
              {m.isHost && count > 1 && (
                <button type="button" role="menuitem" onClick={() => { setMoreOpen(false); m.hostAction("mute-all"); }}><VolumeX size={16} /> Mute everyone</button>
              )}
              {screenShareSupported() && (
                <button type="button" role="menuitem" className="mt-only-sm" onClick={() => { setMoreOpen(false); m.toggleScreen(); }}>
                  {m.screenOn ? <MonitorX size={16} /> : <MonitorUp size={16} />} {m.screenOn ? "Stop presenting" : "Present screen"}
                </button>
              )}
              {isMeeting && (
                <button type="button" role="menuitem" onClick={() => { setMoreOpen(false); setReport({ name: "this meeting" }); }}><Flag size={16} /> Report a problem</button>
              )}
            </Popover>
          </div>
          <div className="mt-anchor">
            <button
              type="button"
              className="mt-ctl mt-leave"
              onClick={() => (m.myRole === "host" ? setLeaveOpen((o) => !o) : m.leave())}
              aria-label="Leave call"
              title="Leave call"
            >
              <PhoneOff size={20} />
            </button>
            <Popover open={leaveOpen} onClose={() => setLeaveOpen(false)} className="mt-pop-up mt-pop-leave">
              <button type="button" role="menuitem" onClick={() => { setLeaveOpen(false); m.leave(); }}><LogOut size={16} /> Leave {isMeeting ? "meeting" : "call"}</button>
              <button
                type="button"
                role="menuitem"
                className="is-danger"
                onClick={() => {
                  setLeaveOpen(false);
                  setConfirm({
                    title: "End for everyone?",
                    text: "Everyone will be removed from the call.",
                    confirm: "End for everyone",
                    danger: true,
                    onConfirm: () => m.hostAction("end"),
                  });
                }}
              >
                <PhoneOff size={16} /> End for everyone
              </button>
            </Popover>
          </div>
        </div>
        <div className="mt-bar-right">
          <button type="button" className={`mt-icon-btn mt-hide-sm${panel === "info" ? " is-active" : ""}`} onClick={() => togglePanel("info")} aria-label="Meeting details" title="Details">
            <Info size={20} />
          </button>
          <button type="button" className={`mt-icon-btn${panel === "people" ? " is-active" : ""}`} onClick={() => togglePanel("people")} aria-label="People" title="People">
            <Users size={20} /><span className="mt-count">{count}</span>
            {m.isHost && m.waitingList.length > 0 && <span className="mt-badge">{m.waitingList.length}</span>}
          </button>
          {!isMeeting && (
            <button type="button" className={`mt-icon-btn${panel === "chat" ? " is-active" : ""}`} onClick={() => togglePanel("chat")} aria-label="In-call messages" title="Chat">
              <MessageSquare size={20} />
            </button>
          )}
        </div>
      </footer>

      <Confirm state={confirm} onClose={() => setConfirm(null)} />
      <ReportDialog target={report} onClose={() => setReport(null)} />
    </div>
  );
}

export default function MeetingRoom() {
  const m = useMeet();
  /* A call fills the screen, so it claims the stage lane and the docked
     players, page guide and scripture sheet step aside. */
  useExclusiveOverlay("meeting-room", Boolean(m?.session), () => {}, "stage");

  if (!m?.session) return null;
  const stage = m.session.stage;
  if (stage === "ended") return <div className="mt-root" role="dialog" aria-modal="true" aria-label="Meeting ended"><EndedScreen /></div>;
  if (stage === "waiting") return <div className="mt-root" role="dialog" aria-modal="true" aria-label="Waiting to be let in"><WaitingScreen /></div>;
  if (stage !== "in") return <div className="mt-root" role="dialog" aria-modal="true" aria-label="Join call"><Lobby /></div>;
  return <CallScreen />;
}
