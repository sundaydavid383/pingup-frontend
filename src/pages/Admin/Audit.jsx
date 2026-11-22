import React, { useEffect, useState } from "react";
import { ScrollText } from "lucide-react";
import {
  PageHeader, Panel, Avatar, Badge, Pager, Empty, ErrorBox, SkeletonRows, Tabs, useAdminQuery, timeAgo,
} from "../../component/Admin/ui";

const ACTION_LABEL = {
  "admin.signin": "Opened the admin console",
  "user.suspend": "Suspended a member",
  "user.unsuspend": "Lifted a suspension",
  "user.role": "Changed a role",
  "user.delete": "Removed a member",
  "user.signout": "Signed a member out everywhere",
  "post.block": "Blocked a post",
  "post.restore": "Restored a post",
  "post.remove": "Removed a post",
  "post.keep": "Kept a flagged post",
  "location.block": "Blocked a location",
  "location.unblock": "Unblocked a location",
  "report.resolved": "Resolved a report",
  "report.dismissed": "Dismissed a report",
  "report.pending": "Reopened a report",
  "announcement.send": "Sent an announcement",
};

const TONE = (a) =>
  /delete|remove|suspend$|block$/.test(a) ? "bad" : /unsuspend|restore|unblock|keep/.test(a) ? "ok" : a === "admin.signin" ? "dim" : "warn";

export default function Audit() {
  const [type, setType] = useState("");
  const [page, setPage] = useState(1);
  useEffect(() => setPage(1), [type]);
  const { data, loading, error, reload } = useAdminQuery("/api/admin/audit", { type: type || undefined, page, limit: 30 });
  const entries = data?.entries || [];

  return (
    <>
      <PageHeader
        eyebrow="Accountability"
        title="Audit log"
        desc="Every moderation and admin action, who took it and when. Entries can’t be edited or deleted from the console."
      />

      <Tabs
        value={type}
        onChange={setType}
        options={[
          { value: "", label: "All" },
          { value: "user", label: "Members" },
          { value: "post", label: "Posts" },
          { value: "location", label: "Locations" },
          { value: "report", label: "Reports" },
          { value: "system", label: "Sign-ins" },
        ]}
      />

      <Panel flush>
        {error ? <ErrorBox message={error} onRetry={reload} /> : loading && !data ? <SkeletonRows /> : !entries.length ? (
          <Empty icon={ScrollText} title="Nothing recorded yet" text="Actions taken in the console will appear here." />
        ) : (
          <>
            <ul className="ad-audit">
              {entries.map((e) => (
                <li key={e._id}>
                  <Avatar user={e.actor} size={32} />
                  <div className="ad-audit-body">
                    <div>
                      <strong>{e.actor?.name || "Unknown"}</strong>{" "}
                      <span className="ad-audit-action">{ACTION_LABEL[e.action] || e.action}</span>
                      {e.targetLabel && <> · <span className="ad-audit-target">{e.targetLabel}</span></>}
                    </div>
                    {e.details && <div className="ad-person-sub">{e.details}</div>}
                  </div>
                  <div className="ad-audit-meta">
                    <Badge tone={TONE(e.action)}>{e.action.split(".")[1]}</Badge>
                    <span className="ad-person-sub" title={new Date(e.createdAt).toLocaleString()}>{timeAgo(e.createdAt)}</span>
                  </div>
                </li>
              ))}
            </ul>
            <Pager page={data.page} pages={data.pages} total={data.total} onPage={setPage} unit="entries" />
          </>
        )}
      </Panel>
    </>
  );
}
