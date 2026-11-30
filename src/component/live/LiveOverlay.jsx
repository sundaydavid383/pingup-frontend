// LiveOverlay — the live room: video stage + live chat.
//   Computers: stage on the left, a themed chat panel on the right.
//   Phones: full-screen video with the chat floating over the bottom.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  X, Mic, MicOff, SwitchCamera, Radio, Eye, Heart, Send, Loader2, Globe, Users, VideoOff,
  MessageSquare, MessageSquareOff, ChevronDown, Volume2, VolumeX, Clock, Pin, Trash2, UserPlus,
} from "lucide-react";
import { useLive } from "../../context/LiveContext";
import { useAuth } from "../../context/AuthContext";
import { useExclusiveOverlay } from "../../context/OverlayContext";
import ProfileAvatar from "../shared/ProfileAvatar";
import ActionNotifier from "../shared/ActionNotifier";
import "../../styles/live.css";

const QUICK = ["🙏 Amen", "🙌 Hallelujah", "❤️", "🔥", "👏"];

function Video({ stream, mirrored, muted, className = "lv-video" }) {
  const ref = useRef(null);
  useEffect(() => {
    if (ref.current && ref.current.srcObject !== stream) {
      ref.current.srcObject = stream || null;
      ref.current.play?.().catch(() => {});
    }
  }, [stream]);
  return <video ref={ref} className={`${className}${mirrored ? " is-mirrored" : ""}`} autoPlay playsInline muted={muted} />;
}

/** The picture, plus a soft blurred copy filling the space around it. */
function StageVideo({ stream, mirrored, muted }) {
  return (
    <>
      <Video stream={stream} mirrored={mirrored} muted className="lv-video-bg" />
      <Video stream={stream} mirrored={mirrored} muted={muted} />
    </>
  );
}

function useClock(since) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!since) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [since]);
  if (!since) return "0:00";
  const s = Math.max(0, Math.floor((now - since) / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`;
}

const sinceLabel = (t) => {
  const mins = Math.floor((Date.now() - t) / 60000);
  if (mins < 1) return "Started just now";
  if (mins < 60) return `Started ${mins} min ago`;
  return `Started ${Math.floor(mins / 60)} h ago`;
};

function Hearts() {
  const { hearts } = useLive();
  return (
    <div className="lv-hearts" aria-hidden="true">
      {hearts.map((h, i) => (
        <span key={h.id} className={`lv-heart-c${i % 3}`} style={{ right: `${8 + h.x}px` }}><Heart size={26} fill="currentColor" /></span>
      ))}
    </div>
  );
}

/** Live chat: pinned card, messages, quick replies and the input. */
function ChatPanel({ host, title, startedAt, isHost, onHeart, onCollapse }) {
  const live = useLive();
  const { user } = useAuth();
  const [text, setText] = useState("");
  const [tab, setTab] = useState("chat");
  const [unseen, setUnseen] = useState(0);
  const listRef = useRef(null);
  const atBottom = useRef(true);
  const count = useRef(live.comments.length);

  useLayoutEffect(() => {
    const el = listRef.current;
    const added = live.comments.length - count.current;
    count.current = live.comments.length;
    if (!el) return;
    if (atBottom.current) el.scrollTop = el.scrollHeight;
    else if (added > 0) setUnseen((n) => n + added);
  }, [live.comments, tab]);

  const onScroll = () => {
    const el = listRef.current;
    atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
    if (atBottom.current) setUnseen(0);
  };
  const jump = () => {
    const el = listRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    atBottom.current = true;
    setUnseen(0);
  };
  const send = (body) => {
    const t = (body ?? text).trim();
    if (!t) return;
    live.sendComment(t);
    if (body === undefined) setText("");
    atBottom.current = true;
  };

  return (
    <aside className="lv-chat" aria-label="Live chat">
      <header className="lv-chat-head">
        {isHost ? (
          <div className="lv-tabs" role="tablist">
            <button type="button" role="tab" aria-selected={tab === "chat"} className={tab === "chat" ? "is-on" : ""} onClick={() => setTab("chat")}>Live chat</button>
            <button type="button" role="tab" aria-selected={tab === "viewers"} className={tab === "viewers" ? "is-on" : ""} onClick={() => setTab("viewers")}>
              Viewers <span className="lv-tab-count">{live.audience.length}</span>
            </button>
          </div>
        ) : (
          <h3>Live chat</h3>
        )}
        <span className="lv-chat-count" title="Watching now"><Eye size={14} /> {live.viewerCount}</span>
        {onCollapse && (
          <button type="button" className="lv-chat-x" onClick={onCollapse} aria-label="Hide chat" title="Hide chat"><MessageSquareOff size={17} /></button>
        )}
      </header>

      {tab === "viewers" ? (
        <ul className="lv-audience">
          {live.audience.length === 0 && <li className="lv-chat-empty">No one is watching yet. Your connections were notified.</li>}
          {live.audience.map((v) => (
            <li key={v.socketId}>
              <ProfileAvatar user={{ _id: v.userId, name: v.name || "Viewer", profilePicUrl: v.profilePicUrl, profilePicBackground: v.profilePicBackground }} size={32} />
              <span>{v.name}</span>
              {isHost && (
                <span className="lv-aud-actions">
                  <button type="button" onClick={() => live.inviteGuest(v.userId)} aria-label={`Invite ${v.name} as a guest`} title="Invite as guest"><UserPlus size={14} /></button>
                  <button type="button" onClick={() => live.restrictViewer(v.userId)} aria-label={`Mute ${v.name}'s comments`} title="Mute comments"><MicOff size={14} /></button>
                  <button type="button" onClick={() => { if (window.confirm(`Remove ${v.name} from this live?`)) live.kickViewer(v.userId, false); }} aria-label={`Remove ${v.name}`} title="Remove"><X size={14} /></button>
                  <button type="button" onClick={() => { if (window.confirm(`Block ${v.name} from rejoining this live?`)) live.kickViewer(v.userId, true); }} aria-label={`Block ${v.name}`} title="Block"><Trash2 size={14} /></button>
                </span>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <>
          <div className="lv-pinned">
            {host && <ProfileAvatar user={{ _id: host._id, name: host.name || "Host", profilePicUrl: host.profilePicUrl, profilePicBackground: host.profilePicBackground }} size={34} />}
            <div className="lv-pinned-text">
              <strong>{title || "Live"}</strong>
              <span>{host?.name}{startedAt ? ` · ${sinceLabel(startedAt)}` : ""}</span>
            </div>
          </div>

          {live.pinnedId && (() => {
            const pc = live.comments.find((c) => c.id === live.pinnedId);
            if (!pc) return null;
            return (
              <div className="lv-pin-banner">
                <span className="lv-pin-tag">Pinned</span>
                <span className="lv-pin-text">{pc.user?.name}: {pc.text}</span>
                {isHost && (
                  <button type="button" className="lv-pin-x" onClick={live.unpinComment} aria-label="Unpin comment"><X size={14} /></button>
                )}
              </div>
            );
          })()}

          <div className="lv-chat-body">
            <ul className="lv-msgs" ref={listRef} onScroll={onScroll} aria-live="polite">
              {live.comments.length === 0 && (
                <li className="lv-chat-empty">{isHost ? "Comments from viewers appear here." : "Say hello 👋 — the host can see your comments."}</li>
              )}
              {live.comments.map((c) =>
                c.system ? (
                  <li key={c.id} className="lv-msg-sys">{c.text}</li>
                ) : (
                  <li key={c.id} className={`lv-msg${c.isHost ? " is-host" : ""}${c.pinned ? " is-pinned" : ""}`}>
                    <ProfileAvatar user={{ _id: c.user?._id, name: c.user?.name || "User", profilePicUrl: c.user?.profilePicUrl, profilePicBackground: c.user?.profilePicBackground }} size={28} />
                    <div className="lv-msg-body">
                      <span className="lv-msg-name">
                        {c.user?.name}
                        {c.isHost && <em className="lv-host-tag">Host</em>}
                        {!c.isHost && String(c.user?._id) === String(user?._id) && <em className="lv-you-tag">You</em>}
                      </span>
                      <span className="lv-msg-text">{c.text}</span>
                    </div>
                    {isHost && !c.isHost && (
                      <span className="lv-msg-actions">
                        <button type="button" onClick={() => (c.pinned ? live.unpinComment() : live.pinComment(c.id))} aria-label={c.pinned ? "Unpin" : "Pin"} title={c.pinned ? "Unpin" : "Pin"}>
                          <Pin size={13} />
                        </button>
                        <button type="button" onClick={() => live.removeComment(c.id)} aria-label="Remove comment" title="Remove"><Trash2 size={13} /></button>
                      </span>
                    )}
                  </li>
                )
              )}
            </ul>
            {unseen > 0 && (
              <button type="button" className="lv-new" onClick={jump}><ChevronDown size={14} /> {unseen} new</button>
            )}
          </div>

          <div className="lv-quick" role="group" aria-label="Quick replies">
            {QUICK.map((q) => (
              <button key={q} type="button" onClick={() => send(q)}>{q}</button>
            ))}
          </div>
          <form className="lv-compose" onSubmit={(e) => { e.preventDefault(); send(); }}>
            <input value={text} onChange={(e) => setText(e.target.value)} placeholder={isHost ? "Reply to your viewers…" : "Add a comment…"} maxLength={300} aria-label="Add a comment" />
            <button type="submit" className="lv-send" disabled={!text.trim()} aria-label="Send comment"><Send size={16} /></button>
            {onHeart && (
              <button type="button" className="lv-heart-btn" onClick={onHeart} aria-label="Send a heart"><Heart size={19} fill="currentColor" /></button>
            )}
          </form>
        </>
      )}
    </aside>
  );
}

function TopBar({ host, title, clock, live, right }) {
  return (
    <div className="lv-top">
      <div className="lv-top-left">
{host && (
            <span className="lv-host-ring">
              <ProfileAvatar user={{ _id: host._id, name: host.name || "Host", profilePicUrl: host.profilePicUrl, profilePicBackground: host.profilePicBackground }} size={38} />
            </span>
          )}
        <div className="lv-host">
          <strong>{host?.name || "Live"}</strong>
          {title && <span>{title}</span>}
        </div>
        {live && (
          <span className="lv-badges">
            <span className="lv-badge"><span className="lv-badge-dot" /> LIVE</span>
            {clock && <span className="lv-chip"><Clock size={12} /> {clock}</span>}
          </span>
        )}
      </div>
      <div className="lv-top-right">{right}</div>
    </div>
  );
}

function Studio() {
  const live = useLive();
  const { user } = useAuth();
  const { studio } = live;
  const [title, setTitle] = useState("");
  const [audience, setAudience] = useState("public");
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [chatOpen, setChatOpen] = useState(true);
  const clock = useClock(studio.startedAt);
  const isLive = studio.stage === "live";
  const me = { _id: user?._id, name: user?.name, profilePicUrl: user?.profilePicUrl, profilePicBackground: user?.profilePicBackground };

  return (
    <div className="lv-root" role="dialog" aria-modal="true" aria-label={isLive ? "You're live" : "Go live"}>
      <div className={`lv-room${isLive && chatOpen ? " has-chat" : ""}`}>
        <section className="lv-stage">
          {live.hostStream ? <StageVideo stream={live.hostStream} mirrored muted /> : (
            <div className="lv-novideo"><VideoOff size={34} /><p>{studio.error || "Starting camera…"}</p></div>
          )}

          <TopBar
            host={isLive ? me : null}
            title={isLive ? studio.title : ""}
            clock={clock}
            live={isLive}
            right={
              <>
                {isLive && <span className="lv-chip lv-chip-lg"><Eye size={14} /> {live.viewerCount}</span>}
                {isLive && !chatOpen && (
                  <button type="button" className="lv-round lv-only-wide" onClick={() => setChatOpen(true)} aria-label="Show chat"><MessageSquare size={18} /></button>
                )}
                <button type="button" className="lv-round" onClick={() => (isLive ? setConfirmEnd(true) : live.endLive())} aria-label={isLive ? "End live video" : "Close"}>
                  <X size={20} />
                </button>
              </>
            }
          />

          {!isLive && (
            <div className="lv-setup">
              <div className="lv-setup-card">
                <div className="lv-setup-who">
                  <ProfileAvatar user={{ _id: user?._id, name: user?.name || "You", profilePicUrl: user?.profilePicUrl, profilePicBackground: user?.profilePicBackground }} size={40} />
                  <div>
                    <strong>Go live</strong>
                    <span>Your live video appears at the top of the feed.</span>
                  </div>
                </div>
                <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} placeholder="Add a title (e.g. Evening devotion)" aria-label="Live video title" />
                <div className="lv-aud" role="radiogroup" aria-label="Who can watch">
                  <button type="button" role="radio" aria-checked={audience === "public"} className={audience === "public" ? "is-on" : ""} onClick={() => setAudience("public")}>
                    <Globe size={15} /> Everyone
                  </button>
                  <button type="button" role="radio" aria-checked={audience === "connections"} className={audience === "connections" ? "is-on" : ""} onClick={() => setAudience("connections")}>
                    <Users size={15} /> My connections
                  </button>
                </div>
                <div className="lv-setup-actions">
                  <button type="button" className={`lv-round${live.micOn ? "" : " is-off"}`} onClick={live.toggleHostMic} aria-label={live.micOn ? "Mute microphone" : "Unmute microphone"}>
                    {live.micOn ? <Mic size={18} /> : <MicOff size={18} />}
                  </button>
                  <button type="button" className="lv-round" onClick={live.flipCamera} aria-label="Switch camera"><SwitchCamera size={18} /></button>
                  <button type="button" className="lv-go" onClick={() => live.goLive({ title, audience })} disabled={studio.stage === "starting" || !live.hostStream}>
                    {studio.stage === "starting" ? <><Loader2 size={16} className="lv-spin" /> Starting…</> : <><Radio size={16} /> Go live</>}
                  </button>
                </div>
              </div>
            </div>
          )}

          {isLive && (
            <>
              <Hearts />
              <div className="lv-host-ctl">
                <button type="button" className={`lv-round${live.micOn ? "" : " is-off"}`} onClick={live.toggleHostMic} aria-label={live.micOn ? "Mute microphone" : "Unmute microphone"}>
                  {live.micOn ? <Mic size={18} /> : <MicOff size={18} />}
                </button>
                <button type="button" className="lv-round" onClick={live.flipCamera} aria-label="Switch camera"><SwitchCamera size={18} /></button>
                <button type="button" className="lv-end" onClick={() => setConfirmEnd(true)}>End live</button>
              </div>
            </>
          )}
        </section>

        {isLive && chatOpen && (
          <ChatPanel host={me} title={studio.title} startedAt={studio.startedAt} isHost onCollapse={() => setChatOpen(false)} />
        )}
      </div>
      {confirmEnd && (
        <div className="lv-confirm">
          <ActionNotifier action="end your live video" onConfirm={() => { setConfirmEnd(false); live.endLive(); }} onCancel={() => setConfirmEnd(false)} />
        </div>
      )}
    </div>
  );
}

function Player() {
  const live = useLive();
  const { watching } = live;
  const info = watching.live;
  const clock = useClock(info?.startedAt);
  const [muted, setMuted] = useState(false);
  const [chatOpen, setChatOpen] = useState(true);
  const host = info?.host;
  const active = watching.stage !== "ended" && watching.stage !== "error";

  return (
    <div className="lv-root" role="dialog" aria-modal="true" aria-label={host ? `${host.name}'s live video` : "Live video"}>
      <div className={`lv-room${active && chatOpen ? " has-chat" : ""}`}>
        <section className="lv-stage">
          {live.remoteStream && watching.stage === "watching" ? (
            <StageVideo stream={live.remoteStream} muted={muted} />
          ) : (
            <div className="lv-novideo">
              {watching.stage === "joining" && <><Loader2 size={30} className="lv-spin" /><p>Joining {host?.name ? `${host.name}’s` : "the"} live…</p></>}
              {watching.stage === "ended" && (
                <div className="lv-ended">
                  {host && <ProfileAvatar user={{ _id: host._id, name: host.name || "Host", profilePicUrl: host.profilePicUrl, profilePicBackground: host.profilePicBackground }} size={64} />}
                  <h3>This live video has ended</h3>
                  <p>Thanks for watching{host?.name ? ` ${host.name}` : ""}.</p>
                  <button type="button" className="lv-end" onClick={live.stopWatching}>Close</button>
                </div>
              )}
              {watching.stage === "error" && (
                <>
                  <VideoOff size={32} />
                  <p>{watching.error}</p>
                  <div style={{ display: "flex", gap: 8 }}>
                    <button type="button" className="lv-ghost" onClick={live.stopWatching}>Close</button>
                    <button type="button" className="lv-end" onClick={() => live.watch(watching.liveId)}>Try again</button>
                  </div>
                </>
              )}
            </div>
          )}

          <TopBar
            host={host}
            title={info?.title}
            clock={watching.stage === "watching" ? clock : ""}
            live={active}
            right={
              <>
                {watching.stage === "watching" && <span className="lv-chip lv-chip-lg lv-only-narrow"><Eye size={14} /> {live.viewerCount}</span>}
                {watching.stage === "watching" && (
                  <button type="button" className="lv-round" onClick={() => setMuted((m) => !m)} aria-label={muted ? "Unmute" : "Mute"} title={muted ? "Unmute" : "Mute"}>
                    {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
                  </button>
                )}
                {active && !chatOpen && (
                  <button type="button" className="lv-round lv-only-wide" onClick={() => setChatOpen(true)} aria-label="Show chat"><MessageSquare size={18} /></button>
                )}
                <button type="button" className="lv-round" onClick={live.stopWatching} aria-label="Close live video"><X size={20} /></button>
              </>
            }
          />
          {active && <Hearts />}

          {/* Guest speakers' video (relayed by the host) */}
          {active && Object.keys(live.guestStreams || {}).length > 0 && (
            <div className="lv-guests">
              {Object.entries(live.guestStreams).map(([gid, stream]) => {
                const g = (live.guests || []).find((x) => String(x.userId) === String(gid));
                return (
                  <div key={gid} className="lv-guest-tile">
                    <Video stream={stream} muted className="lv-video" />
                    {g?.name && <span className="lv-guest-name">{g.name}</span>}
                  </div>
                );
              })}
            </div>
          )}

          {watching.asGuest && (
            <button type="button" className="lv-guest-leave" onClick={live.leaveGuest}>Leave speaker</button>
          )}
        </section>

        {active && chatOpen && (
          <ChatPanel host={host} title={info?.title} startedAt={info?.startedAt} onHeart={live.sendHeart} onCollapse={() => setChatOpen(false)} />
        )}
      </div>

      {live.guestInvite && (
        <div className="lv-confirm">
          <div className="lv-guest-invite">
            <h3>Invited to speak</h3>
            <p>{live.guestInvite.from?.name || "The host"} invited you to join as a guest speaker in “{live.guestInvite.title || "this live"}”. Your camera and mic will be shown to viewers.</p>
            <div className="lv-guest-invite-actions">
              <button type="button" className="lv-ghost" onClick={live.rejectGuest}>Decline</button>
              <button type="button" className="lv-end" onClick={live.acceptGuest}><Radio size={15} /> Accept</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function LiveOverlay() {
  const live = useLive();
  // A live room owns the whole screen, so it claims the stage lane: the mini
  // players, the Bible bar, the page guide and the scripture sheet all stand
  // down while it's open.
  useExclusiveOverlay(
    "live-room",
    Boolean(live?.studio || live?.watching),
    () => {},
    "stage"
  );
  if (!live) return null;
  if (live.studio) return <Studio />;
  if (live.watching) return <Player />;
  return null;
}
