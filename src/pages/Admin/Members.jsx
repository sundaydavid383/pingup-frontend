import React, { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { Search, Download, Users, ExternalLink, LogOut, FileText, MapPin } from "lucide-react";
import axiosBase from "../../utils/axiosBase";
import { useAdmin } from "../../component/Admin/AdminGate";
import {
  PageHeader, Panel, Avatar, Badge, Pager, Drawer, Confirm, Empty, ErrorBox, SkeletonRows,
  useAdminQuery, useDebounced, useToast, timeAgo, notifyChanged, errMsg,
} from "../../component/Admin/ui";

const ROLE_TONE = { admin: "ink", moderator: "warn", user: "dim" };

export const DURATIONS = [
  { value: "1", label: "1 hour" },
  { value: "24", label: "24 hours" },
  { value: "72", label: "3 days" },
  { value: "168", label: "7 days" },
  { value: "720", label: "30 days" },
  { value: "0", label: "Until I lift it" },
];

const untilText = (d) =>
  d ? new Date(d).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : null;

const statusBadge = (u) =>
  u.isSuspended
    ? <Badge tone="bad">{u.suspendedUntil ? `suspended · until ${new Date(u.suspendedUntil).toLocaleDateString(undefined, { day: "numeric", month: "short" })}` : "suspended"}</Badge>
    : <Badge tone="ok">active</Badge>;

function toCsv(users) {
  const cols = ["name", "username", "email", "role", "status", "joined", "lastActive"];
  const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const rows = users.map((u) => [u.name, u.username, u.email, u.role, u.isSuspended ? "suspended" : "active",
    u.createdAt?.slice(0, 10), u.lastActiveAt?.slice(0, 10)].map(esc).join(","));
  return [cols.join(","), ...rows].join("\n");
}

function MemberDrawer({ id, onClose, onChanged, toast }) {
  const me = useAdmin();
  const { data, loading, error, reload } = useAdminQuery(id ? `/api/admin/users/${id}` : null, {});
  const [confirm, setConfirm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [hours, setHours] = useState("24");
  const [removePosts, setRemovePosts] = useState(false);
  const u = data?.user;
  useEffect(() => { setHours("24"); setRemovePosts(false); }, [id]);
  const isSelf = u && String(u._id) === String(me?._id);

  const patch = async (body, okMsg) => {
    setBusy(true);
    try {
      await axiosBase.patch(`/api/admin/users/${id}`, body);
      toast(okMsg);
      reload();
      onChanged();
    } catch (e) {
      toast(errMsg(e), "error");
    } finally {
      setBusy(false);
    }
  };

  const signOutEverywhere = async () => {
    setBusy(true);
    try {
      await axiosBase.post(`/api/admin/users/${id}/sign-out`);
      toast("Signed out on every device");
    } catch (e) {
      toast(errMsg(e), "error");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (reason) => {
    try {
      const r = await axiosBase.delete(`/api/admin/users/${id}`, { data: { removePosts, reason } });
      toast(removePosts ? `Member removed with ${r.data.postsRemoved || 0} posts` : "Member removed");
      onChanged();
      onClose();
    } catch (e) {
      toast(errMsg(e), "error");
    }
  };

  return (
    <Drawer
      open={!!id}
      onClose={onClose}
      title={u?.name || "Member"}
      footer={u && !isSelf && (
        <>
          {u.isSuspended
            ? <button className="ad-btn ad-btn-primary" disabled={busy} onClick={() => patch({ suspended: false }, "Suspension lifted")}>Lift suspension</button>
            : <button className="ad-btn ad-btn-ghost" disabled={busy} onClick={() => setConfirm("suspend")}>Suspend</button>}
          <button className="ad-btn ad-btn-ghost" disabled={busy} onClick={() => setConfirm("signout")} title="End every login session"><LogOut size={14} /> Sign out</button>
          {me?.role === "admin" && u.role !== "admin" && (
            <button className="ad-btn ad-btn-danger" disabled={busy} onClick={() => setConfirm("remove")}>Remove</button>
          )}
        </>
      )}
    >
      {!id ? null : loading && !u ? <SkeletonRows n={5} /> : error ? <ErrorBox message={error} onRetry={reload} /> : u && (
        <>
          <div style={{ display: "flex", gap: 14, alignItems: "center" }}>
            <Avatar user={u} size={60} />
            <div style={{ minWidth: 0 }}>
              <div className="ad-person-name" style={{ fontSize: 17 }}>{u.name}{u.isOnline && <span className="ad-online" title="Online" />}</div>
              <div className="ad-person-sub">@{u.username}</div>
              <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
                <Badge tone={ROLE_TONE[u.role]}>{u.role}</Badge>
                {statusBadge(u)}
              </div>
            </div>
          </div>

          {u.isSuspended && (
            <p className="ad-flags" style={{ marginTop: 14 }}>
              Suspended {u.suspendedUntil ? <>until <strong>{untilText(u.suspendedUntil)}</strong> (lifts automatically)</> : <strong>until lifted by hand</strong>}
              {u.suspendedReason ? <> · Reason: {u.suspendedReason}</> : null}
            </p>
          )}

          <dl className="ad-kv">
            <dt>Email</dt><dd>{u.email}</dd>
            <dt>Joined</dt><dd>{new Date(u.createdAt).toLocaleDateString(undefined, { dateStyle: "medium" })}</dd>
            <dt>Last active</dt><dd>{u.isOnline ? "Online now" : timeAgo(u.lastActiveAt)}</dd>
            <dt>Sign-in</dt><dd style={{ textTransform: "capitalize" }}>{u.provider || "email"}</dd>
            {(u.currentCity || u.country) && <><dt>Location</dt><dd><MapPin size={12} style={{ verticalAlign: -1 }} /> {[u.currentCity, u.country].filter(Boolean).join(", ")}</dd></>}
            {u.churchName && <><dt>Church</dt><dd>{u.churchName}{u.churchRole ? ` · ${u.churchRole}` : ""}</dd></>}
            <dt>Activity</dt><dd>{u.postCount} posts · {u.followers} followers · {u.connections} connections</dd>
            <dt>Reports</dt><dd>{u.reportsAgainst ? <Badge tone="bad">{u.reportsAgainst} against them</Badge> : "None"}</dd>
          </dl>

          {me?.role === "admin" && !isSelf && (
            <label className="ad-field">
              <span>Role</span>
              <select className="ad-select" style={{ width: "100%" }} value={u.role} disabled={busy}
                onChange={(e) => patch({ role: e.target.value }, `Role changed to ${e.target.value}`)}>
                <option value="user">Member</option>
                <option value="moderator">Moderator — can review posts & reports</option>
                <option value="admin">Admin — full access</option>
              </select>
            </label>
          )}

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <Link to={`/profile/${u._id}`} className="ad-btn ad-btn-ghost ad-btn-sm"><ExternalLink size={14} /> View profile</Link>
            <Link to={`/admin/posts?user=${u._id}&name=${encodeURIComponent(u.name || "")}`} className="ad-btn ad-btn-ghost ad-btn-sm"><FileText size={14} /> Their posts</Link>
          </div>

          {u.recentPosts?.length > 0 && (
            <>
              <h3 className="ad-panel-title" style={{ margin: "22px 0 8px" }}>Recent posts</h3>
              <ul className="ad-list">
                {u.recentPosts.map((p) => (
                  <li key={p._id} style={{ display: "block" }}>
                    <div style={{ fontSize: 13.5, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{p.content || "(media post)"}</div>
                    <div className="ad-person-sub">{timeAgo(p.createdAt)} · {p.likesCount} likes{p.isFlagged ? " · flagged" : ""}</div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}

      <Confirm
        open={confirm === "suspend"}
        title={`Suspend ${u?.name}?`}
        text="They’re signed out everywhere immediately and can’t sign back in while the suspension lasts."
        confirmLabel="Suspend"
        danger
        withReason
        onCancel={() => setConfirm(null)}
        onConfirm={async (reason) => {
          await patch(
            { suspended: true, reason, durationHours: Number(hours) },
            hours === "0" ? "Member suspended until lifted" : `Member suspended for ${DURATIONS.find((d) => d.value === hours)?.label}`
          );
          setConfirm(null);
        }}
      >
        <label className="ad-field">
          <span>How long</span>
          <div className="ad-duration">
            {DURATIONS.map((d) => (
              <button key={d.value} type="button" className={hours === d.value ? "is-on" : ""} onClick={() => setHours(d.value)}>{d.label}</button>
            ))}
          </div>
        </label>
      </Confirm>
      <Confirm
        open={confirm === "signout"}
        title={`Sign ${u?.name} out everywhere?`}
        text="Every device they’re signed in on is logged out. They can sign straight back in — use Suspend to keep them out."
        confirmLabel="Sign out everywhere"
        onCancel={() => setConfirm(null)}
        onConfirm={async () => { await signOutEverywhere(); setConfirm(null); }}
      />
      <Confirm
        open={confirm === "remove"}
        title={`Remove ${u?.name}?`}
        text="Their account is closed, they’re signed out everywhere and can’t sign in again. This can’t be undone from the console."
        confirmLabel="Remove member"
        danger
        withReason
        reasonLabel="Reason (kept in the audit log)"
        onCancel={() => setConfirm(null)}
        onConfirm={async (reason) => { await remove(reason); setConfirm(null); }}
      >
        <label className="ad-check-row">
          <input type="checkbox" checked={removePosts} onChange={(e) => setRemovePosts(e.target.checked)} />
          <span>Also remove all of their posts from every feed</span>
        </label>
      </Confirm>
    </Drawer>
  );
}

export default function Members() {
  const [search, setSearch] = useState("");
  const [role, setRole] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState(null);
  const q = useDebounced(search);
  const { show, node } = useToast();
  useEffect(() => setPage(1), [q, role, status]);

  const { data, loading, error, reload } = useAdminQuery("/api/admin/users", { search: q, role, status, page, limit: 20 });
  const users = data?.users || [];

  const exportCsv = () => {
    const blob = new Blob([toCsv(users)], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `members-page-${page}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <>
      <PageHeader
        eyebrow="People"
        title="Members"
        desc="Search, review and manage everyone in the circle."
        actions={<button className="ad-btn ad-btn-ghost" onClick={exportCsv} disabled={!users.length}><Download size={15} /> Export this page</button>}
      />

      <div className="ad-toolbar">
        <div className="ad-search">
          <Search size={16} />
          <input className="ad-input" placeholder="Search name, username or email" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search members" />
        </div>
        <select className="ad-select" value={role} onChange={(e) => setRole(e.target.value)} aria-label="Filter by role">
          <option value="">All roles</option>
          <option value="user">Members</option>
          <option value="moderator">Moderators</option>
          <option value="admin">Admins</option>
        </select>
        <select className="ad-select" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status">
          <option value="">Any status</option>
          <option value="online">Online now</option>
          <option value="active">Active</option>
          <option value="suspended">Suspended</option>
        </select>
      </div>

      <Panel flush>
        {error ? <ErrorBox message={error} onRetry={reload} /> : loading && !data ? <SkeletonRows /> : !users.length ? (
          <Empty icon={Users} title="No members match" text="Try a different search or filter." />
        ) : (
          <>
            <div className="ad-table-wrap">
              <table className="ad-table">
                <thead>
                  <tr><th>Member</th><th className="hide-sm">Email</th><th>Role</th><th>Status</th><th className="hide-sm">Joined</th><th className="hide-sm">Last active</th></tr>
                </thead>
                <tbody>
                  {users.map((u) => (
                    <tr key={u._id} className="clickable" onClick={() => setOpenId(u._id)} tabIndex={0} onKeyDown={(e) => e.key === "Enter" && setOpenId(u._id)}>
                      <td>
                        <div className="ad-person">
                          <Avatar user={u} />
                          <div style={{ minWidth: 0 }}>
                            <div className="ad-person-name">{u.name}{u.isOnline && <span className="ad-online" title="Online" />}</div>
                            <div className="ad-person-sub">@{u.username}</div>
                          </div>
                        </div>
                      </td>
                      <td className="hide-sm">{u.email}</td>
                      <td><Badge tone={ROLE_TONE[u.role]}>{u.role === "user" ? "member" : u.role}</Badge></td>
                      <td>{statusBadge(u)}</td>
                      <td className="hide-sm">{new Date(u.createdAt).toLocaleDateString(undefined, { dateStyle: "medium" })}</td>
                      <td className="hide-sm">{u.isOnline ? "now" : timeAgo(u.lastActiveAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager page={data.page} pages={data.pages} total={data.total} onPage={setPage} unit="members" />
          </>
        )}
      </Panel>

      <MemberDrawer id={openId} onClose={() => setOpenId(null)} onChanged={() => { reload(); notifyChanged(); }} toast={show} />
      {node}
    </>
  );
}
