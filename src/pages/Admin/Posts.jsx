import React, { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { Search, FileText, Flag, Trash2, CheckCircle2, Heart, MessageCircle, ExternalLink } from "lucide-react";
import axiosBase from "../../utils/axiosBase";
import {
  PageHeader, Panel, Avatar, Badge, Pager, Confirm, Empty, ErrorBox, SkeletonRows,
  useAdminQuery, useDebounced, useToast, timeAgo, notifyChanged, errMsg,
} from "../../component/Admin/ui";

const isVideo = (a) => a.type === "video" || /\.(mp4|webm|mov)$/i.test(a.url || "");

/** Shared by the Posts and Flagged pages. */
export function PostModeration({ flaggedOnly = false }) {
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("recent");
  const [page, setPage] = useState(1);
  const [confirm, setConfirm] = useState(null); // { post, action }
  const q = useDebounced(search);
  const { show, node } = useToast();
  useEffect(() => setPage(1), [q, sort]);

  const { data, loading, error, reload } = useAdminQuery("/api/admin/posts", {
    search: q, page, limit: 15, flagged: flaggedOnly ? "true" : undefined, sort,
  });
  const posts = data?.posts || [];

  const act = async (post, action, reason) => {
    try {
      if (action === "remove") await axiosBase.delete(`/api/admin/posts/${post._id}`, { data: { reason } });
      else await axiosBase.post(`/api/admin/posts/${post._id}/clear-flags`);
      show(action === "remove" ? "Post removed — the author was notified" : "Flags cleared, post kept");
      reload();
      notifyChanged();
    } catch (e) {
      show(errMsg(e), "error");
    }
  };

  return (
    <>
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
      </div>

      <Panel flush>
        {error ? <ErrorBox message={error} onRetry={reload} /> : loading && !data ? <SkeletonRows /> : !posts.length ? (
          flaggedOnly
            ? <Empty icon={CheckCircle2} title="Nothing flagged" text="When members report a post it lands here." />
            : <Empty icon={FileText} title="No posts found" />
        ) : (
          <>
            {posts.map((p) => (
              <article key={p._id} className="ad-post">
                <div className="ad-post-head">
                  <div className="ad-person">
                    <Avatar user={p.user} />
                    <div style={{ minWidth: 0 }}>
                      <div className="ad-person-name">{p.user?.name || "Deleted member"}</div>
                      <div className="ad-person-sub">@{p.user?.username} · {timeAgo(p.createdAt)} · {p.visibility}</div>
                    </div>
                  </div>
                  <div className="ad-post-actions">
                    {p.isFlagged && (
                      <button className="ad-btn ad-btn-ghost ad-btn-sm" onClick={() => setConfirm({ post: p, action: "keep" })}><CheckCircle2 size={14} /> Keep</button>
                    )}
                    <button className="ad-btn ad-btn-sm ad-btn-danger" onClick={() => setConfirm({ post: p, action: "remove" })}><Trash2 size={14} /> Remove</button>
                  </div>
                </div>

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
                  <Link to={`/post/${p._id}`} target="_blank" rel="noreferrer" style={{ color: "inherit" }}><ExternalLink size={12} /> Open</Link>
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
        open={confirm?.action === "remove"}
        title="Remove this post?"
        text="It disappears from every feed. The author gets a notification with your reason."
        confirmLabel="Remove post"
        danger
        withReason
        onCancel={() => setConfirm(null)}
        onConfirm={async (reason) => { await act(confirm.post, "remove", reason); setConfirm(null); }}
      />
      <Confirm
        open={confirm?.action === "keep"}
        title="Keep this post?"
        text="Its reports are dismissed and it leaves the flagged queue."
        confirmLabel="Keep post"
        onCancel={() => setConfirm(null)}
        onConfirm={async () => { await act(confirm.post, "keep"); setConfirm(null); }}
      />
      {node}
    </>
  );
}

export default function Posts() {
  return (
    <>
      <PageHeader eyebrow="Content" title="Posts" desc="Everything shared in the circle, newest first." />
      <PostModeration />
    </>
  );
}
