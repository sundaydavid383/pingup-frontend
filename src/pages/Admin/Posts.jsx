import React, { useState, useEffect } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  Search, FileText, Flag, Trash2, CheckCircle2, Heart, MessageCircle, ExternalLink, EyeOff, RotateCcw, X,
} from "lucide-react";
import axiosBase from "../../utils/axiosBase";
import {
  PageHeader, Panel, Avatar, Badge, Pager, Confirm, Empty, ErrorBox, SkeletonRows, Tabs,
  useAdminQuery, useDebounced, useToast, timeAgo, notifyChanged, errMsg,
} from "../../component/Admin/ui";

const isVideo = (a) => a.type === "video" || /\.(mp4|webm|mov)$/i.test(a.url || "");

const ACTIONS = {
  block: {
    title: "Block this post?",
    text: "It’s hidden from every feed and profile straight away. You can restore it later from the Blocked tab. The author is notified with your reason.",
    label: "Block post",
    danger: true,
    withReason: true,
    done: "Post blocked — the author was notified",
  },
  remove: {
    title: "Remove this post?",
    text: "It’s taken down for good and can’t be restored from the console. The author is notified with your reason.",
    label: "Remove post",
    danger: true,
    withReason: true,
    done: "Post removed — the author was notified",
  },
  restore: {
    title: "Restore this post?",
    text: "It becomes visible again to the same audience as before. The author is told it was restored.",
    label: "Restore post",
    done: "Post restored",
  },
  keep: {
    title: "Keep this post?",
    text: "Its reports are dismissed and it leaves the flagged queue.",
    label: "Keep post",
    done: "Flags cleared, post kept",
  },
};

/** Shared by the Posts and Flagged pages. */
export function PostModeration({ flaggedOnly = false }) {
  const [params, setParams] = useSearchParams();
  const userFilter = params.get("user") || "";
  const userName = params.get("name") || "";
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("recent");
  const [status, setStatus] = useState("live");
  const [page, setPage] = useState(1);
  const [confirm, setConfirm] = useState(null); // { post, action }
  const q = useDebounced(search);
  const { show, node } = useToast();
  useEffect(() => setPage(1), [q, sort, status, userFilter]);

  const { data, loading, error, reload } = useAdminQuery("/api/admin/posts", {
    search: q,
    page,
    limit: 15,
    flagged: flaggedOnly ? "true" : undefined,
    sort,
    status: flaggedOnly ? "live" : status,
    user: userFilter || undefined,
  });
  const posts = data?.posts || [];

  const act = async (post, action, reason) => {
    try {
      if (action === "remove") await axiosBase.delete(`/api/admin/posts/${post._id}`, { data: { reason } });
      else if (action === "block") await axiosBase.post(`/api/admin/posts/${post._id}/block`, { reason });
      else if (action === "restore") await axiosBase.post(`/api/admin/posts/${post._id}/restore`);
      else await axiosBase.post(`/api/admin/posts/${post._id}/clear-flags`);
      show(ACTIONS[action].done);
      reload();
      notifyChanged();
    } catch (e) {
      show(errMsg(e), "error");
    }
  };

  const clearUser = () => {
    params.delete("user");
    params.delete("name");
    setParams(params, { replace: true });
  };

  const current = confirm ? ACTIONS[confirm.action] : null;

  return (
    <>
      {!flaggedOnly && (
        <Tabs
          value={status}
          onChange={setStatus}
          options={[
            { value: "live", label: "Live" },
            { value: "blocked", label: "Blocked" },
            { value: "removed", label: "Removed" },
          ]}
        />
      )}

      <div className="ad-toolbar">
        <div className="ad-search">
          <Search size={16} />
          <input className="ad-input" placeholder="Search post text" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search posts" />
        </div>
        {!flaggedOnly && (
          <select className="ad-select" value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort posts">
            <option value="recent">Newest first</option>
            <option value="popular">Most liked</option>
          </select>
        )}
        {userFilter && (
          <span className="ad-filter-chip">
            Posts by {userName || "one member"}
            <button type="button" onClick={clearUser} aria-label="Show all members"><X size={13} /></button>
          </span>
        )}
      </div>

      <Panel flush>
        {error ? <ErrorBox message={error} onRetry={reload} /> : loading && !data ? <SkeletonRows /> : !posts.length ? (
          flaggedOnly
            ? <Empty icon={CheckCircle2} title="Nothing flagged" text="When members report a post it lands here." />
            : status === "blocked"
              ? <Empty icon={EyeOff} title="No blocked posts" text="Posts you block are kept here so you can restore them." />
              : status === "removed"
                ? <Empty icon={Trash2} title="Nothing removed" />
                : <Empty icon={FileText} title="No posts found" />
        ) : (
          <>
            {posts.map((p) => (
              <article key={p._id} className={`ad-post${p.isBlocked || p.isDeleted ? " ad-post-hidden" : ""}`}>
                <div className="ad-post-head">
                  <div className="ad-person">
                    <Avatar user={p.user} />
                    <div style={{ minWidth: 0 }}>
                      <div className="ad-person-name">{p.user?.name || "Deleted member"}</div>
                      <div className="ad-person-sub">@{p.user?.username} · {timeAgo(p.createdAt)} · {p.visibility}</div>
                    </div>
                  </div>
                  <div className="ad-post-actions">
                    {p.isBlocked ? (
                      <>
                        <button className="ad-btn ad-btn-ghost ad-btn-sm" onClick={() => setConfirm({ post: p, action: "restore" })}><RotateCcw size={14} /> Restore</button>
                        <button className="ad-btn ad-btn-sm ad-btn-danger" onClick={() => setConfirm({ post: p, action: "remove" })}><Trash2 size={14} /> Remove</button>
                      </>
                    ) : p.isDeleted ? (
                      <Badge tone="dim">removed</Badge>
                    ) : (
                      <>
                        {p.isFlagged && (
                          <button className="ad-btn ad-btn-ghost ad-btn-sm" onClick={() => setConfirm({ post: p, action: "keep" })}><CheckCircle2 size={14} /> Keep</button>
                        )}
                        <button className="ad-btn ad-btn-ghost ad-btn-sm" onClick={() => setConfirm({ post: p, action: "block" })}><EyeOff size={14} /> Block</button>
                        <button className="ad-btn ad-btn-sm ad-btn-danger" onClick={() => setConfirm({ post: p, action: "remove" })}><Trash2 size={14} /> Remove</button>
                      </>
                    )}
                  </div>
                </div>

                {p.isBlocked && (
                  <p className="ad-flags">
                    <strong>Blocked</strong> {timeAgo(p.blockedAt)}{p.blockedBy?.name ? ` by ${p.blockedBy.name}` : ""}
                    {p.blockedReason ? ` — ${p.blockedReason}` : ""}
                  </p>
                )}
                {!p.isBlocked && p.isDeleted && p.deleteReason && (
                  <p className="ad-flags"><strong>Removed</strong> — {p.deleteReason}</p>
                )}

                {p.content && <p className="ad-post-body">{p.content.length > 600 ? `${p.content.slice(0, 600)}…` : p.content}</p>}
                {p.attachments?.length > 0 && (
                  <div className="ad-thumbs">
                    {p.attachments.slice(0, 4).map((a, i) =>
                      isVideo(a) ? <video key={i} src={a.url} muted preload="metadata" /> : <img key={i} src={a.url} alt="" loading="lazy" />
                    )}
                  </div>
                )}

                <div className="ad-post-meta">
                  <span><Heart size={12} /> {p.likesCount || 0}</span>
                  <span><MessageCircle size={12} /> {p.commentsCount || 0}</span>
                  {p.isFlagged && <Badge tone="bad"><Flag size={11} /> {p.flags?.length || 1} report{p.flags?.length === 1 ? "" : "s"}</Badge>}
                  {!p.isDeleted && (
                    <Link to={`/post/${p._id}`} target="_blank" rel="noreferrer" style={{ color: "inherit" }}><ExternalLink size={12} /> Open</Link>
                  )}
                </div>

                {p.isFlagged && p.flags?.length > 0 && (
                  <ul className="ad-flags ad-list" style={{ listStyle: "none" }}>
                    {p.flags.map((f, i) => (
                      <li key={i} style={{ border: 0, padding: "3px 0", display: "block" }}>
                        <strong>{f.user?.name || "A member"}:</strong> {f.reason || "No reason given"} <span className="ad-person-sub">· {timeAgo(f.createdAt)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </article>
            ))}
            <Pager page={data.page} pages={data.pages} total={data.total} onPage={setPage} unit="posts" />
          </>
        )}
      </Panel>

      <Confirm
        open={!!confirm}
        title={current?.title}
        text={current?.text}
        confirmLabel={current?.label}
        danger={current?.danger}
        withReason={current?.withReason}
        onCancel={() => setConfirm(null)}
        onConfirm={async (reason) => { await act(confirm.post, confirm.action, reason); setConfirm(null); }}
      />
      {node}
    </>
  );
}

export default function Posts() {
  return (
    <>
      <PageHeader eyebrow="Content" title="Posts" desc="Everything shared in the circle. Block to hide a post (restorable), or remove it for good." />
      <PostModeration />
    </>
  );
}
