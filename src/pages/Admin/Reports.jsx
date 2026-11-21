import React, { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { ShieldCheck, Check, X, RotateCcw, UserX } from "lucide-react";
import axiosBase from "../../utils/axiosBase";
import {
  PageHeader, Panel, Avatar, Badge, Pager, Tabs, Confirm, Empty, ErrorBox, SkeletonRows,
  useAdminQuery, useToast, timeAgo, notifyChanged, errMsg,
} from "../../component/Admin/ui";

const STATUS_TONE = { pending: "warn", resolved: "ok", dismissed: "dim" };

export default function Reports() {
  const [status, setStatus] = useState("pending");
  const [type, setType] = useState("");
  const [page, setPage] = useState(1);
  const [confirm, setConfirm] = useState(null);
  const { show, node } = useToast();
  useEffect(() => setPage(1), [status, type]);

  const { data, loading, error, reload } = useAdminQuery("/api/admin/reports", { status, type, page, limit: 15 });
  const reports = data?.reports || [];

  const setReport = async (r, next, resolution = "") => {
    try {
      await axiosBase.patch(`/api/admin/reports/${r._id}`, { status: next, resolution });
      show(next === "pending" ? "Report reopened" : `Report ${next}`);
      reload();
      notifyChanged();
    } catch (e) {
      show(errMsg(e), "error");
    }
  };

  const suspend = async (r, reason) => {
    try {
      await axiosBase.patch(`/api/admin/users/${r.targetUser._id}`, { suspended: true, reason });
      await axiosBase.patch(`/api/admin/reports/${r._id}`, { status: "resolved", resolution: `Member suspended: ${reason}` });
      show(`${r.targetUser.name} suspended`);
      reload();
      notifyChanged();
    } catch (e) {
      show(errMsg(e), "error");
    }
  };

  return (
    <>
      <PageHeader eyebrow="Moderation" title="Reports" desc="What members flagged about people and posts." />

      <div className="ad-toolbar">
        <Tabs value={status} onChange={setStatus} options={[
          { value: "pending", label: "Open" },
          { value: "resolved", label: "Resolved" },
          { value: "dismissed", label: "Dismissed" },
          { value: "", label: "All" },
        ]} />
        <select className="ad-select" value={type} onChange={(e) => setType(e.target.value)} aria-label="Report type" style={{ marginBottom: 14 }}>
          <option value="">People & posts</option>
          <option value="user">People</option>
          <option value="post">Posts</option>
        </select>
      </div>

      <Panel flush>
        {error ? <ErrorBox message={error} onRetry={reload} /> : loading && !data ? <SkeletonRows /> : !reports.length ? (
          <Empty icon={ShieldCheck} title={status === "pending" ? "No open reports" : "Nothing here"} text={status === "pending" ? "The community is in good shape." : undefined} />
        ) : (
          <>
            {reports.map((r) => (
              <article key={r._id} className="ad-post">
                <div className="ad-post-head">
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                      <Badge tone={r.targetType === "post" ? "warn" : "bad"}>{r.targetType === "post" ? "post" : "person"}</Badge>
                      <Badge tone={STATUS_TONE[r.status]}>{r.status}</Badge>
                      <span className="ad-person-sub">{timeAgo(r.createdAt)} · reported by {r.reporter?.name || "a member"}</span>
                    </div>
                    <p className="ad-post-body">“{r.reason}”</p>
                  </div>
                  <div className="ad-post-actions">
                    {r.status === "pending" ? (
                      <>
                        <button className="ad-btn ad-btn-ghost ad-btn-sm" onClick={() => setReport(r, "dismissed", "No action needed")}><X size={14} /> Dismiss</button>
                        <button className="ad-btn ad-btn-primary ad-btn-sm" onClick={() => setReport(r, "resolved", "Handled")}><Check size={14} /> Resolve</button>
                      </>
                    ) : (
                      <button className="ad-btn ad-btn-ghost ad-btn-sm" onClick={() => setReport(r, "pending")}><RotateCcw size={14} /> Reopen</button>
                    )}
                  </div>
                </div>

                <div className="ad-post-meta">
                  {r.targetUser && (
                    <span className="ad-person">
                      <Avatar user={r.targetUser} size={24} />
                      <Link to={`/profile/${r.targetUser._id}`} style={{ color: "inherit" }}>{r.targetUser.name}</Link>
                      {r.targetUser.isSuspended && <Badge tone="bad">suspended</Badge>}
                    </span>
                  )}
                  {r.targetPost && (
                    r.targetPost.isDeleted
                      ? <Badge tone="dim">post removed</Badge>
                      : <Link to={`/post/${r.targetPost._id}`} target="_blank" rel="noreferrer" style={{ color: "inherit" }}>View post: “{(r.targetPost.content || "media").slice(0, 60)}”</Link>
                  )}
                  {r.status === "pending" && r.targetUser && !r.targetUser.isSuspended && (
                    <button className="ad-btn ad-btn-sm ad-btn-ghost" onClick={() => setConfirm(r)}><UserX size={14} /> Suspend {r.targetUser.name?.split(" ")[0]}</button>
                  )}
                  {r.resolution && r.status !== "pending" && <span>Outcome: {r.resolution}{r.resolvedBy ? ` — ${r.resolvedBy.name}` : ""}</span>}
                </div>
              </article>
            ))}
            <Pager page={data.page} pages={data.pages} total={data.total} onPage={setPage} unit="reports" />
          </>
        )}
      </Panel>

      <Confirm
        open={!!confirm}
        title={`Suspend ${confirm?.targetUser?.name}?`}
        text="They’re signed out everywhere and this report is marked resolved."
        confirmLabel="Suspend"
        danger
        withReason
        onCancel={() => setConfirm(null)}
        onConfirm={async (reason) => { await suspend(confirm, reason || "Community guidelines"); setConfirm(null); }}
      />
      {node}
    </>
  );
}
