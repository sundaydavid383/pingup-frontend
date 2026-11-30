// GroupChat — a group conversation. `compact` is the in-call side panel.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import moment from "moment";
import { ArrowLeft, Phone, Video, Info, Send, ImagePlus, X, Trash2, Loader2, PhoneCall, Users } from "lucide-react";
import toast from "react-hot-toast";
import { useAuth } from "../../context/AuthContext";
import { groupsApi, errorText, useGroups } from "../../context/GroupsContext";
import { useMeet } from "../../context/MeetContext";
import ProfileAvatar from "../shared/ProfileAvatar";
import GroupAvatar from "./GroupAvatar";
import GroupInfoPanel from "./GroupInfoPanel";
import "../../styles/groups.css";
import { usePageActive } from "../../context/PageActivity";
import { safeUrl } from "../../utils/safeUrl";

const dayLabel = (d) => {
  const m = moment(d);
  if (m.isSame(moment(), "day")) return "Today";
  if (m.isSame(moment().subtract(1, "day"), "day")) return "Yesterday";
  return m.isSame(moment(), "year") ? m.format("dddd, MMMM D") : m.format("MMMM D, YYYY");
};

export default function GroupChat({ groupId, compact = false, onBack }) {
  const { user } = useAuth();
  const { groups, markRead, setOpenGroup, refresh } = useGroups();
  const meet = useMeet();
  const me = String(user?._id);
  const summary = groups.find((g) => g._id === groupId);

  const [group, setGroup] = useState(null);
  const [messages, setMessages] = useState([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [olderLoading, setOlderLoading] = useState(false);
  const [error, setError] = useState("");
  const [gone, setGone] = useState("");
  const [text, setText] = useState("");
  const [file, setFile] = useState(null);
  const [sending, setSending] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);

  const listRef = useRef(null);
  const pageActiveRef = useRef(true);
  const atBottomRef = useRef(true);
  const restoreRef = useRef(null);
  const inputRef = useRef(null);
  const filePreview = useMemo(() => (file ? URL.createObjectURL(file) : ""), [file]);
  useEffect(() => () => filePreview && URL.revokeObjectURL(filePreview), [filePreview]);

  const loadGroup = useCallback(async () => {
    try {
      setGroup(await groupsApi.get(groupId));
    } catch (err) {
      const st = err?.response?.status;
      if (st === 403 || st === 404) setGone(st === 404 ? "This group no longer exists." : "You're no longer a member of this group.");
    }
  }, [groupId]);

  // Load group + latest messages
  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError("");
    setGone("");
    setMessages([]);
    setInfoOpen(false);
    atBottomRef.current = true;
    loadGroup();
    groupsApi
      .messages(groupId)
      .then((res) => {
        if (!alive) return;
        setMessages(res.messages || []);
        setHasMore(!!res.hasMore);
      })
      .catch((err) => {
        if (!alive) return;
        const st = err?.response?.status;
        if (st === 403 || st === 404) setGone("You're no longer a member of this group.");
        else setError("Couldn't load messages. Check your connection.");
      })
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupId]);

  // "This group is open" only while its page is on screen (not when Messages
  // is kept alive in the background).
  const pageActive = usePageActive();
  pageActiveRef.current = pageActive;
  useEffect(() => {
    if (!pageActive) return;
    if (!compact) setOpenGroup(groupId);
    markRead(groupId);
    // Opening the group clears its notifications from the device's panel.
    navigator.serviceWorker?.controller?.postMessage({ type: "CLEAR_GROUP_NOTIFICATIONS", groupId });
    return () => {
      if (!compact) setOpenGroup(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupId, pageActive, compact]);

  // Live updates
  useEffect(() => {
    const onMsg = (e) => {
      const { groupId: gid, message } = e.detail || {};
      if (gid !== groupId) return;
      setMessages((prev) => (prev.some((m) => m._id === message._id) ? prev : [...prev, message]));
      if (document.visibilityState === "visible" && pageActiveRef.current) markRead(groupId);
    };
    const onDel = (e) => {
      const { groupId: gid, messageId } = e.detail || {};
      if (gid !== groupId) return;
      setMessages((prev) => prev.map((m) => (m._id === messageId ? { ...m, isDeleted: true, text: "", mediaUrl: "" } : m)));
    };
    const onUpdated = (e) => e.detail?.groupId === groupId && loadGroup();
    const onRemoved = (e) => {
      if (e.detail?.groupId !== groupId) return;
      const r = e.detail.reason;
      setGone(r === "deleted" ? "This group was deleted." : r === "left" ? "You left this group." : "You were removed from this group.");
    };
    const onVisible = () => document.visibilityState === "visible" && pageActiveRef.current && markRead(groupId);
    window.addEventListener("group:message", onMsg);
    window.addEventListener("group:message-deleted", onDel);
    window.addEventListener("group:updated", onUpdated);
    window.addEventListener("group:removed", onRemoved);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("group:message", onMsg);
      window.removeEventListener("group:message-deleted", onDel);
      window.removeEventListener("group:updated", onUpdated);
      window.removeEventListener("group:removed", onRemoved);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [groupId, loadGroup, markRead]);

  // Scroll: stick to the bottom for new messages, keep position when loading older ones.
  useLayoutEffect(() => {
    const el = listRef.current;
    if (!el) return;
    if (restoreRef.current != null) {
      el.scrollTop = el.scrollHeight - restoreRef.current;
      restoreRef.current = null;
    } else if (atBottomRef.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages, loading]);

  const onScroll = () => {
    const el = listRef.current;
    if (!el) return;
    atBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    if (el.scrollTop < 60 && hasMore && !olderLoading && messages.length) loadOlder();
  };

  const loadOlder = async () => {
    setOlderLoading(true);
    try {
      const res = await groupsApi.messages(groupId, messages[0]?.createdAt);
      restoreRef.current = listRef.current ? listRef.current.scrollHeight - listRef.current.scrollTop : null;
      setMessages((prev) => [...(res.messages || []), ...prev]);
      setHasMore(!!res.hasMore);
    } catch {
      /* try again on next scroll */
    } finally {
      setOlderLoading(false);
    }
  };

  const send = async (e) => {
    e?.preventDefault();
    const body = text.trim();
    if ((!body && !file) || sending) return;
    setSending(true);
    try {
      let payload = { text: body };
      if (file) {
        payload = new FormData();
        payload.append("media", file);
        if (body) payload.append("text", body);
      }
      const msg = await groupsApi.send(groupId, payload);
      atBottomRef.current = true;
      setMessages((prev) => (prev.some((m) => m._id === msg._id) ? prev : [...prev, msg]));
      setText("");
      setFile(null);
      inputRef.current?.focus();
    } catch (err) {
      toast.error(errorText(err, "Couldn't send. Check your connection."));
    } finally {
      setSending(false);
    }
  };

  const pickFile = (e) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    if (!/^(image|video|audio)\//.test(f.type)) return toast.error("You can send photos, videos and audio.");
    if (f.size > 50 * 1024 * 1024) return toast.error("That file is larger than 50 MB.");
    setFile(f);
  };

  const removeMessage = async (m) => {
    try {
      await groupsApi.deleteMessage(groupId, m._id);
    } catch (err) {
      toast.error(errorText(err));
    }
  };

  const info = group || summary;
  const isAdmin = (group?.myRole || summary?.myRole) === "admin";
  const meeting = summary?.meeting || group?.meeting;
  const inThisCall = meet?.session?.groupId === groupId && meet?.session?.stage !== "prejoin";
  const startCall = (video) => meet?.openMeeting(groupId, { groupName: info?.name, video });

  const rows = useMemo(() => {
    const out = [];
    let lastDay = "";
    messages.forEach((m, i) => {
      const day = moment(m.createdAt).format("YYYY-MM-DD");
      if (day !== lastDay) {
        out.push({ kind: "day", key: `d-${day}`, label: dayLabel(m.createdAt) });
        lastDay = day;
      }
      const prev = messages[i - 1];
      const startsRun =
        !prev || prev.type === "system" || prev.type === "call" || String(prev.sender?._id) !== String(m.sender?._id) ||
        moment(m.createdAt).diff(moment(prev.createdAt), "minutes") > 5 || moment(prev.createdAt).format("YYYY-MM-DD") !== day;
      out.push({ kind: "msg", key: m._id, m, startsRun });
    });
    return out;
  }, [messages]);

  if (gone) {
    return (
      <div className={`gc${compact ? " is-compact" : ""}`}>
        <div className="gc-gone">
          <Users size={28} />
          <p>{gone}</p>
          {!compact && <button type="button" className="pro-btn pro-btn-secondary" onClick={() => { refresh(); onBack?.(); }}>Back to messages</button>}
        </div>
      </div>
    );
  }

  return (
    <div className={`gc${compact ? " is-compact" : ""}`}>
      {!compact && (
        <header className="gc-head">
          {onBack && (
            <button type="button" className="gc-icon" onClick={onBack} aria-label="Back"><ArrowLeft size={20} /></button>
          )}
          <button type="button" className="gc-title" onClick={() => setInfoOpen(true)}>
            <GroupAvatar group={info} size={40} />
            <span className="gc-title-text">
              <span className="gc-name">{info?.name || "Group"}</span>
              <span className="gc-sub">
                {meeting ? <span className="gc-live-dot">Call in progress · {meeting.count} {meeting.count === 1 ? "person" : "people"}</span> : info ? `${info.memberCount} members` : ""}
              </span>
            </span>
          </button>
          <div className="gc-actions">
            <button type="button" className="gc-icon" onClick={() => startCall(false)} aria-label="Start a voice call" title="Voice call" disabled={!info}><Phone size={19} /></button>
            <button type="button" className="gc-icon" onClick={() => startCall(true)} aria-label="Start a video call" title="Video call" disabled={!info}><Video size={20} /></button>
            <button type="button" className={`gc-icon${infoOpen ? " is-on" : ""}`} onClick={() => setInfoOpen((o) => !o)} aria-label="Group info" title="Group info"><Info size={19} /></button>
          </div>
        </header>
      )}

      {!compact && meeting && !inThisCall && (
        <div className="gc-callbar">
          <PhoneCall size={16} />
          <span>
            {meeting.kind === "audio" ? "Voice" : "Video"} call in progress with {meeting.participants?.map((p) => p.name).slice(0, 2).join(", ")}
            {meeting.count > 2 ? ` and ${meeting.count - 2} more` : ""}
          </span>
          <button type="button" className="pro-btn pro-btn-primary pro-btn-sm" onClick={() => startCall(meeting.kind !== "audio")}>Join</button>
        </div>
      )}

      <div className="gc-main">
        <div className="gc-list" ref={listRef} onScroll={onScroll} aria-live="polite">
          {olderLoading && <div className="gc-older"><Loader2 size={16} className="pp-spin" /></div>}
          {loading && (
            <div className="gc-loading"><Loader2 size={20} className="pp-spin" /> Loading messages…</div>
          )}
          {!loading && error && <div className="gc-loading">{error}</div>}
          {!loading && !error && messages.length === 0 && (
            <div className="gc-empty">No messages yet. Say hello 👋</div>
          )}
          {rows.map((r) => {
            if (r.kind === "day") return <div key={r.key} className="gc-day"><span>{r.label}</span></div>;
            const m = r.m;
            if (m.type === "system") return <div key={r.key} className="gc-sys">{m.text}</div>;
            if (m.type === "call") {
              return (
                <div key={r.key} className="gc-sys gc-sys-call">
                  {m.meta?.kind === "audio" ? <Phone size={13} /> : <Video size={13} />} {m.text}
                  <span className="gc-sys-time">{moment(m.createdAt).format("h:mm A")}</span>
                </div>
              );
            }
            const mine = String(m.sender?._id) === me;
            const canDelete = !m.isDeleted && (mine || isAdmin);
            return (
              <div key={r.key} className={`gc-msg${mine ? " is-mine" : ""}${r.startsRun ? " starts-run" : ""}`}>
                {!mine && (
                  <div className="gc-msg-avatar">
                    {r.startsRun && (
                      <ProfileAvatar user={{ _id: m.sender?._id, name: m.sender?.name || "User", profilePicUrl: m.sender?.profilePicUrl, profilePicBackground: m.sender?.profilePicBackground }} size={30} />
                    )}
                  </div>
                )}
                <div className="gc-msg-col">
                  {!mine && r.startsRun && <div className="gc-sender">{m.sender?.name || m.sender?.username}</div>}
                  <div className={`gc-bubble${m.isDeleted ? " is-deleted" : ""}${m.type !== "text" && !m.isDeleted ? " has-media" : ""}`}>
                    {m.isDeleted ? (
                      <em>This message was deleted</em>
                    ) : (
                      <>
                        {m.type === "image" && m.mediaUrl && (
                          <a href={safeUrl(m.mediaUrl) || m.mediaUrl} target="_blank" rel="noopener noreferrer"><img src={m.mediaUrl} alt="Shared photo" loading="lazy" /></a>
                        )}
                        {m.type === "video" && m.mediaUrl && <video src={m.mediaUrl} controls preload="metadata" />}
                        {m.type === "audio" && m.mediaUrl && <audio src={m.mediaUrl} controls preload="metadata" />}
                        {m.text && <p>{m.text}</p>}
                      </>
                    )}
                    <span className="gc-time">{moment(m.createdAt).format("h:mm A")}</span>
                  </div>
                </div>
                {canDelete && (
                  <button type="button" className="gc-del" onClick={() => removeMessage(m)} aria-label="Delete message" title="Delete">
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {infoOpen && group && !compact && (
          <GroupInfoPanel group={group} onClose={() => setInfoOpen(false)} onChanged={loadGroup} />
        )}
      </div>

      <form className="gc-composer" onSubmit={send}>
        {file && (
          <div className="gc-attach">
            {file.type.startsWith("image/") ? <img src={filePreview} alt="" /> : <span className="gc-attach-name">{file.name}</span>}
            <button type="button" className="gc-icon" onClick={() => setFile(null)} aria-label="Remove attachment"><X size={16} /></button>
          </div>
        )}
        <div className="gc-compose-row">
          <label className="gc-icon" title="Attach a photo, video or audio" aria-label="Attach a file">
            <ImagePlus size={20} />
            <input type="file" accept="image/*,video/*,audio/*" hidden onChange={pickFile} />
          </label>
          <textarea
            ref={inputRef}
            rows={1}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send();
              }
            }}
            placeholder={`Message ${info?.name || "the group"}`}
            aria-label="Message"
            maxLength={4000}
          />
          <button type="submit" className="gc-send" disabled={sending || (!text.trim() && !file)} aria-label="Send">
            {sending ? <Loader2 size={18} className="pp-spin" /> : <Send size={18} />}
          </button>
        </div>
      </form>
    </div>
  );
}
