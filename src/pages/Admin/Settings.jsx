import React from "react";
import { RefreshCw } from "lucide-react";
import { useAdmin } from "../../component/Admin/AdminGate";
import { PageHeader, Panel, Badge, ErrorBox, SkeletonRows, useAdminQuery } from "../../component/Admin/ui";

const uptime = (s) => {
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`;
};

const Check = ({ ok, okText = "Configured", badText = "Not configured" }) => (
  <Badge tone={ok ? "ok" : "warn"}>{ok ? okText : badText}</Badge>
);

export default function AdminSettings() {
  const admin = useAdmin();
  const { data, loading, error, reload } = useAdminQuery("/api/admin/system");
  const s = data?.system;

  return (
    <>
      <PageHeader
        eyebrow="System"
        title="Health & access"
        desc="What’s running right now, and whether alerts and calls can be delivered."
        actions={<button className="ad-btn ad-btn-ghost" onClick={reload}><RefreshCw size={15} /> Refresh</button>}
      />

      {error ? <Panel><ErrorBox message={error} onRetry={reload} /></Panel> : (
        <div className="ad-grid ad-grid-2">
          <Panel title="Live">
            {loading && !s ? <SkeletonRows n={4} /> : (
              <>
                <div className="ad-health"><span>Members online</span><strong>{s.onlineUsers}</strong></div>
                <div className="ad-health"><span>Open connections</span><strong>{s.sockets}</strong></div>
                <div className="ad-health"><span>Calls in progress</span><strong>{s.activeCalls}</strong></div>
                <div className="ad-health"><span>Calls in the last 24h</span><strong>{s.calls24h} <span className="ad-person-sub">({s.missed24h} missed)</span></strong></div>
                <div className="ad-health"><span>Database</span><Badge tone={s.dbState === "connected" ? "ok" : "bad"}>{s.dbState}</Badge></div>
                <div className="ad-health"><span>Server uptime</span><strong>{uptime(s.uptimeSec)} · {s.memoryMb} MB · {s.node}</strong></div>
              </>
            )}
          </Panel>

          <Panel title="Delivery">
            {loading && !s ? <SkeletonRows n={4} /> : (
              <>
                <div className="ad-health"><span>Push alerts (VAPID)</span><Check ok={s.pushConfigured} /></div>
                <div className="ad-health"><span>Devices registered for push</span><strong>{s.pushSubscriptions} <span className="ad-person-sub">({s.pushUsers} members)</span></strong></div>
                <div className="ad-health"><span>Email (Brevo)</span><Check ok={s.emailConfigured} /></div>
                <div className="ad-health">
                  <span>Dedicated TURN relay for calls</span>
                  <Check ok={s.turnConfigured} badText="Using free relay" />
                </div>
                {!s.turnConfigured && (
                  <p className="ad-person-sub" style={{ marginTop: 10, lineHeight: 1.5 }}>
                    Calls between strict networks (some mobile carriers, offices) need a TURN relay. The free public relay works but is rate-limited — set <code>XIRSYS_*</code> or <code>TURN_SERVER_URL</code> on the server for reliable calls.
                  </p>
                )}
              </>
            )}
          </Panel>

          <Panel title="Your access">
            <div className="ad-health"><span>Signed in as</span><strong>{admin?.name}</strong></div>
            <div className="ad-health"><span>Role</span><Badge tone="ink">{admin?.role}</Badge></div>
            <p className="ad-person-sub" style={{ marginTop: 12, lineHeight: 1.6 }}>
              <strong>Moderators</strong> can review posts and reports, block or remove posts, suspend members (for a set time or indefinitely) and sign them out everywhere.<br />
              <strong>Admins</strong> can also change roles, remove members, block countries, cities and IP ranges, read the audit log and send announcements.<br />
              Opening the console always needs a code sent to your email; it stays unlocked for 12 hours on this device. Use <em>Lock console</em> in the sidebar to end it early.
            </p>
          </Panel>
        </div>
      )}
    </>
  );
}
