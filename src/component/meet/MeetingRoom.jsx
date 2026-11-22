// MeetingRoom — lobby + in-call screen for group calls (see MeetContext).
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Mic, MicOff, Video, VideoOff, MonitorUp, MonitorX, Hand, PhoneOff, Users, MessageSquare,
  SmilePlus, X, Loader2, ShieldCheck, BellRing,
} from "lucide-react";
import { useMeet, screenShareSupported } from "../../context/MeetContext";
import { useAuth } from "../../context/AuthContext";
import { useGroups, groupsApi } from "../../context/GroupsContext";
import ProfileAvatar from "../shared/ProfileAvatar";
import GroupChat from "../groups/GroupChat";
import "../../styles/meet.css";

const EMOJIS = ["👍", "❤️", "🙏", "👏", "😂", "🎉"];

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

function Tile({ person, stream, showVideo, mirrored, speaking, isSelf, compact, screen }) {
  return (
    <div className={`mt-tile${speaking ? " is-speaking" : ""}${compact ? " is-compact" : ""}`}>
      {showVideo && stream ? (
        <VideoEl stream={stream} mirrored={mirrored} contain={screen} />
      ) : (
        <div className="mt-tile-avatar">
          <ProfileAvatar user={{ name: person.name || "Guest", profilePicUrl: person.profilePicUrl, profilePicBackground: person.profilePicBackground }} size={compact ? 44 : 84} />
        </div>
      )}
      <div className="mt-tile-label">
        {person.audio === false && <MicOff size={13} className="mt-ico-muted" aria-label="Muted" />}
        <span>{isSelf ? "You" : person.name}{screen ? " (presenting)" : ""}</span>
      </div>
      {person.hand && <span className="mt-hand" title="Hand raised"><Hand size={14} /></span>}
      {person.state && person.state !== "connected" && !isSelf && (
        <span className="mt-conn">{person.state === "failed" ? "Reconnecting…" : "Connecting…"}</span>
      )}
    </div>
  );
}

/** People panel: who's here, and members you can ring into the call. */
function PeoplePanel({ everyone }) {
  const m = useMeet();
  const { user } = useAuth();
  const [members, setMembers] = useState(null);
  const [ringing, setRinging] = useState({});
  useEffect(() => {
    let alive = true;
    groupsApi.get(m.session.groupId).then((g) => alive && setMembers(g.members || [])).catch(() => alive && setMembers([]));
    return () => { alive = false; };
  }, [m.session.groupId]);
  const here = new Set(everyone.map((p) => String(p.info?.userId || "")).filter(Boolean));
  const absent = (members || []).filter((x) => !here.has(String(x.user._id)) && String(x.user._id) !== String(user?._id));
  const ring = async (ids, key) => {
    setRinging((r) => ({ ...r, [key]: true }));
    await m.invite(ids);
    setTimeout(() => setRinging((r) => ({ ...r, [key]: false })), 30000);
  };
  return (
    <div className="mt-people-wrap">
      <div className="mt-people-label">In the call · {everyone.length}</div>
      <ul className="mt-people">
        {everyone.map((p) => (
          <li key={p.id}>
            <ProfileAvatar user={{ name: p.info?.name || "Guest", profilePicUrl: p.info?.profilePicUrl, profilePicBackground: p.info?.profilePicBackground }} size={34} />
            <span className="mt-people-name">{p.id === "self" ? `${p.info.name} (You)` : p.info?.name}</span>
            <span className="mt-people-icons">
              {p.info?.hand && <Hand size={15} />}
              {p.info?.audio === false ? <MicOff size={15} /> : <Mic size={15} />}
            </span>
          </li>
        ))}
      </ul>
      <div className="mt-people-label mt-invite-head">
        <span>Invite to this call</span>
        {absent.length > 1 && (
          <button type="button" className="mt-ring-all" onClick={() => ring(undefined, "all")} disabled={ringing.all}>
            <BellRing size={13} /> {ringing.all ? "Ringing…" : "Ring everyone"}
          </button>
        )}
      </div>
      {members === null ? (
        <div className="mt-people-note"><Loader2 size={14} className="mt-spin" /> Loading members…</div>
      ) : absent.length === 0 ? (
        <div className="mt-people-note">Everyone in the group is here.</div>
      ) : (
        <ul className="mt-people">
          {absent.map((x) => {
            const id = String(x.user._id);
            return (
              <li key={id}>
                <ProfileAvatar user={{ name: x.user.name || "Member", profilePicUrl: x.user.profilePicUrl, profilePicBackground: x.user.profilePicBackground }} size={34} />
                <span className="mt-people-name">{x.user.name || x.user.username}</span>
                <button type="button" className="mt-ring" onClick={() => ring([id], id)} disabled={ringing[id] || ringing.all} aria-label={`Ring ${x.user.name}`}>
                  <BellRing size={13} /> {ringing[id] || ringing.all ? "Ringing" : "Ring"}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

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
                  <ProfileAvatar key={p.userId} user={{ name: p.name, profilePicUrl: p.profilePicUrl, profilePicBackground: p.profilePicBackground }} size={30} />
                ))}
              </div>
              <span>{inCall.map((p) => p.name).slice(0, 3).join(", ")}{inCall.length > 3 ? ` and ${inCall.length - 3} more` : ""} {inCall.length === 1 ? "is" : "are"} in this call</span>
            </>
          ) : (
            <span>No one else is here yet. Members will be told you started a call.</span>
          )}
        </div>
        <div className="mt-lobby-actions">
          <button type="button" className="mt-join" onClick={m.join} disabled={joining || m.preparing}>
            {m.preparing ? <><Loader2 size={16} className="mt-spin" /> Starting camera…</>
              : joining ? <><Loader2 size={16} className="mt-spin" /> Joining…</>
              : inCall.length ? "Join now" : "Start call"}
          </button>
          <button type="button" className="mt-cancel" onClick={m.leave} disabled={joining}>Cancel</button>
        </div>
        <p className="mt-lobby-note"><ShieldCheck size={14} /> Only members of this group can join.</p>
      </div>
    </div>
  );
}

export default function MeetingRoom() {
  const m = useMeet();
  const { user } = useAuth();
  const [panel, setPanel] = useState(null); // null | "people" | "chat"
  const [emojiOpen, setEmojiOpen] = useState(false);
  const elapsed = useElapsed(m?.startedAt);

  // Esc closes side panels / emoji picker
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      if (emojiOpen) setEmojiOpen(false);
      else if (panel) setPanel(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [panel, emojiOpen]);

  const remote = useMemo(() => Object.entries(m?.peers || {}).map(([id, p]) => ({ id, ...p })), [m?.peers]);
  if (!m?.session) return null;
  if (m.session.stage !== "in") {
    return (
      <div className="mt-root" role="dialog" aria-modal="true" aria-label="Join call">
        <Lobby />
      </div>
    );
  }

  const self = {
    id: "self",
    info: { userId: user?._id, name: user?.name || "You", profilePicUrl: user?.profilePicUrl, profilePicBackground: user?.profilePicBackground, audio: m.audioOn, video: m.videoOn, screen: m.screenOn, hand: m.hand },
    stream: m.localStream,
  };
  const everyone = [self, ...remote];
  const presenter = m.screenOn ? self : remote.find((p) => p.info?.screen);
  const count = everyone.length;
  const cols = count <= 1 ? 1 : count <= 4 ? 2 : count <= 9 ? 3 : 4;

  const tileFor = (p, compact) => {
    const isSelf = p.id === "self";
    const info = { ...(p.info || {}), state: p.state };
    const showVideo = isSelf ? !!(m.screenOn || m.videoOn) : !!(info.video || info.screen);
    return (
      <Tile
        key={p.id}
        person={info}
        stream={p.stream}
        showVideo={showVideo}
        mirrored={isSelf && !m.screenOn}
        speaking={m.speaking.has(p.id)}
        isSelf={isSelf}
        compact={compact}
        screen={!!info.screen}
      />
    );
  };

  return (
    <div className="mt-root is-call" role="dialog" aria-modal="true" aria-label={`Call in ${m.session.groupName}`}>
      {remote.map((p) => <AudioEl key={`a-${p.id}`} stream={p.stream} />)}

      <header className="mt-top">
        <div className="mt-top-title">
          <strong>{m.session.groupName}</strong>
          <span>{elapsed} · {count} {count === 1 ? "person" : "people"}</span>
        </div>
      </header>

      <div className={`mt-body${panel ? " has-panel" : ""}`}>
        <main className="mt-stage">
          {presenter ? (
            <div className="mt-spotlight">
              <div className="mt-spot-main">{tileFor(presenter)}</div>
              <div className="mt-strip">{everyone.filter((p) => p !== presenter).map((p) => tileFor(p, true))}</div>
            </div>
          ) : (
            <div className="mt-grid" style={{ "--cols": cols }} data-count={count}>
              {everyone.map((p) => tileFor(p))}
            </div>
          )}
          {count === 1 && (
            <div className="mt-alone">
              <p>You're the only one here.</p>
              <p className="mt-alone-sub">Group members were notified — they can join from the group chat.</p>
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
          <aside className="mt-panel" aria-label={panel === "people" ? "People" : "In-call messages"}>
            <div className="mt-panel-head">
              <h3>{panel === "people" ? `People (${count})` : "In-call messages"}</h3>
              <button type="button" className="mt-icon-btn" onClick={() => setPanel(null)} aria-label="Close panel"><X size={18} /></button>
            </div>
            {panel === "people" ? (
              <PeoplePanel everyone={everyone} />
            ) : (
              <div className="mt-chat"><GroupChat groupId={m.session.groupId} compact /></div>
            )}
          </aside>
        )}
      </div>

      <footer className="mt-bar">
        <div className="mt-bar-left">{elapsed}</div>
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
          <div className="mt-emoji-wrap">
            <button type="button" className={`mt-ctl${emojiOpen ? " is-active" : ""}`} onClick={() => setEmojiOpen((o) => !o)} aria-label="Send a reaction" title="React">
              <SmilePlus size={20} />
            </button>
            {emojiOpen && (
              <div className="mt-emoji-pop" role="menu">
                {EMOJIS.map((e) => (
                  <button key={e} type="button" role="menuitem" onClick={() => { m.react(e); setEmojiOpen(false); }} aria-label={`React ${e}`}>{e}</button>
                ))}
              </div>
            )}
          </div>
          <button type="button" className="mt-ctl mt-leave" onClick={m.leave} aria-label="Leave call" title="Leave call">
            <PhoneOff size={20} />
          </button>
        </div>
        <div className="mt-bar-right">
          <button type="button" className={`mt-icon-btn${panel === "people" ? " is-active" : ""}`} onClick={() => setPanel(panel === "people" ? null : "people")} aria-label="People" title="People">
            <Users size={20} /><span className="mt-count">{count}</span>
          </button>
          <button type="button" className={`mt-icon-btn${panel === "chat" ? " is-active" : ""}`} onClick={() => setPanel(panel === "chat" ? null : "chat")} aria-label="In-call messages" title="Chat">
            <MessageSquare size={20} />
          </button>
        </div>
      </footer>
    </div>
  );
}
