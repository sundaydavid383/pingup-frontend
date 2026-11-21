import React, { useState } from "react";
import { Megaphone, Send, Search, X } from "lucide-react";
import axiosBase from "../../utils/axiosBase";
import { useAdmin } from "../../component/Admin/AdminGate";
import {
  PageHeader, Panel, Avatar, Badge, Empty, ErrorBox, SkeletonRows,
  useAdminQuery, useDebounced, useToast, timeAgo, errMsg,
} from "../../component/Admin/ui";

const AUDIENCE_LABEL = { all: "Everyone", moderators: "Moderators & admins", admins: "Admins", user: "One member" };

function MemberPicker({ value, onChange }) {
  const [search, setSearch] = useState("");
  const q = useDebounced(search, 250);
  const { data, loading } = useAdminQuery(q.length >= 2 ? "/api/admin/users" : null, { search: q, limit: 6 });

  if (value) {
    return (
      <div className="ad-person" style={{ padding: 8, border: "1px solid var(--ad-line-2)", borderRadius: 12 }}>
        <Avatar user={value} size={30} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="ad-person-name">{value.name}</div>
          <div className="ad-person-sub">@{value.username}</div>
        </div>
        <button type="button" className="ad-icon-btn" onClick={() => onChange(null)} aria-label="Change member"><X size={14} /></button>
      </div>
    );
  }
  return (
    <div>
      <div className="ad-search">
        <Search size={16} />
        <input className="ad-input" placeholder="Type a name, username or email" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Find member" />
      </div>
      {q.length >= 2 && (
        <ul className="ad-list" style={{ marginTop: 8 }}>
          {loading && <li className="ad-person-sub">Searching…</li>}
          {!loading && !data?.users?.length && <li className="ad-person-sub">No one found</li>}
          {data?.users?.map((u) => (
            <li key={u._id}>
              <button type="button" className="ad-person" style={{ background: "none", border: 0, cursor: "pointer", width: "100%", textAlign: "left", padding: 0 }} onClick={() => onChange(u)}>
                <Avatar user={u} size={30} />
                <span><span className="ad-person-name">{u.name}</span> <span className="ad-person-sub">@{u.username}</span></span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Composer used for broadcasts and direct notices. */
export function Composer({ direct = false, onSent }) {
  const admin = useAdmin();
  const [f, setF] = useState({ title: "", body: "", link: "", audience: direct ? "user" : "all", inApp: true, push: true });
  const [member, setMember] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const { show, node } = useToast();

  if (admin?.role !== "admin") {
    return <Panel><Empty icon={Megaphone} title="Admins only" text="Moderators can review content; sending notices needs the admin role." /></Panel>;
  }

  const submit = async (e) => {
    e.preventDefault();
    setErr("");
    if (direct && !member) return setErr("Choose who to send this to.");
    if (f.audience === "all" && !window.confirm("Send this to every member?")) return;
    setBusy(true);
    try {
      const { data } = await axiosBase.post("/api/admin/announcements", {
        title: f.title, body: f.body, link: f.link, audience: f.audience,
        targetUser: member?._id, channels: { inApp: f.inApp, push: f.push },
      });
      show(`Sent to ${data.announcement.recipients} ${data.announcement.recipients === 1 ? "member" : "members"}`);
      setF((s) => ({ ...s, title: "", body: "", link: "" }));
      setMember(null);
      onSent?.();
    } catch (e2) {
      setErr(errMsg(e2, "Couldn’t send"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel title={direct ? "Send a notice" : "New announcement"}>
      <form onSubmit={submit}>
        {direct ? (
          <div className="ad-field"><span>To</span><MemberPicker value={member} onChange={setMember} /></div>
        ) : (
          <label className="ad-field">
            <span>Audience</span>
            <select className="ad-select" style={{ width: "100%" }} value={f.audience} onChange={(e) => setF({ ...f, audience: e.target.value })}>
              <option value="all">Everyone</option>
              <option value="moderators">Moderators & admins</option>
              <option value="admins">Admins only</option>
            </select>
          </label>
        )}
        <label className="ad-field">
          <span>Title</span>
          <input className="ad-input" value={f.title} maxLength={140} required onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="e.g. Sunday service goes live at 9am" />
        </label>
        <label className="ad-field">
          <span>Message</span>
          <textarea className="ad-input" rows={4} value={f.body} maxLength={2000} required onChange={(e) => setF({ ...f, body: e.target.value })} />
          <small>{f.body.length}/2000</small>
        </label>
        <label className="ad-field">
          <span>Open this page when tapped (optional)</span>
          <input className="ad-input" value={f.link} placeholder="/bible" onChange={(e) => setF({ ...f, link: e.target.value })} />
          <small>An in-app path such as /bible, /discover or /post/…</small>
        </label>
        <div className="ad-field">
          <span>Deliver via</span>
          <label className="ad-check"><input type="checkbox" checked={f.inApp} onChange={(e) => setF({ ...f, inApp: e.target.checked })} /> Notification bell</label>
          <label className="ad-check"><input type="checkbox" checked={f.push} onChange={(e) => setF({ ...f, push: e.target.checked })} /> Push to devices</label>
        </div>
        {err && <p className="ad-flags" role="alert" style={{ margin: "0 0 14px" }}>{err}</p>}
        <button className="ad-btn ad-btn-primary" disabled={busy || !f.title || !f.body}><Send size={15} /> {busy ? "Sending…" : "Send"}</button>
      </form>
      {node}
    </Panel>
  );
}

export function History({ directOnly = false, refreshKey }) {
  const { data, loading, error, reload } = useAdminQuery("/api/admin/announcements", { k: refreshKey });
  const items = (data?.announcements || []).filter((a) => (directOnly ? a.audience === "user" : a.audience !== "user"));
  return (
    <Panel title={directOnly ? "Recently sent" : "Sent announcements"} flush>
      {error ? <ErrorBox message={error} onRetry={reload} /> : loading && !data ? <SkeletonRows n={3} /> : !items.length ? (
        <Empty icon={Megaphone} title="Nothing sent yet" />
      ) : items.map((a) => (
        <article key={a._id} className="ad-post">
          <div className="ad-post-head">
            <div style={{ minWidth: 0 }}>
              <div className="ad-person-name">{a.title}</div>
              <p className="ad-post-body" style={{ margin: "6px 0" }}>{a.body}</p>
            </div>
          </div>
          <div className="ad-post-meta">
            <Badge tone="dim">{a.audience === "user" ? `To ${a.targetUser?.name || "member"}` : AUDIENCE_LABEL[a.audience]}</Badge>
            <span>{a.recipients} recipient{a.recipients === 1 ? "" : "s"}</span>
            <span>{[a.channels?.inApp && "bell", a.channels?.push && "push"].filter(Boolean).join(" + ")}</span>
            <span>by {a.createdBy?.name} · {timeAgo(a.createdAt)}</span>
          </div>
        </article>
      ))}
    </Panel>
  );
}

export default function Announcements() {
  const [k, setK] = useState(0);
  return (
    <>
      <PageHeader eyebrow="Outreach" title="Announcements" desc="Reach the whole circle on their bell and their lock screen." />
      <div className="ad-grid ad-grid-2">
        <Composer onSent={() => setK((x) => x + 1)} />
        <History refreshKey={k} />
      </div>
    </>
  );
}
