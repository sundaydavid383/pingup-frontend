import React, { useEffect, useState } from "react";
import { useTheme } from "../../context/ThemeContext";
import { Link } from "react-router-dom";
import { Users, FileText, Flag, ShieldAlert, Radio, PhoneCall, Table2, BarChart3 } from "lucide-react";
import { AreaChart, Area, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";
import { PageHeader, Panel, Stat, Trend, Avatar, Badge, ErrorBox, SkeletonRows, Empty, useAdminQuery, timeAgo } from "../../component/Admin/ui";

// Chart colours come from the active theme (charts need real colour values,
// so we read the CSS variables and refresh them when the theme changes).
const readVar = (name, fallback) =>
  (typeof window !== "undefined" && getComputedStyle(document.documentElement).getPropertyValue(name).trim()) || fallback;
function useChartColors() {
  const { currentTheme } = useTheme();
  const [colors, setColors] = useState(null);
  useEffect(() => {
    // wait a frame so the new theme's variables are applied first
    const id = requestAnimationFrame(() => setColors({
      series: readVar("--primary", "#2f5bd8"),
      grid: readVar("--pro-border", "#e5e7eb"),
      axis: readVar("--pro-muted", "#64748b"),
      ink: readVar("--pro-text", "#0f172a"),
      surface: readVar("--pro-surface", "#ffffff"),
    }));
    return () => cancelAnimationFrame(id);
  }, [currentTheme]);
  return colors || { series: "#2f5bd8", grid: "#e5e7eb", axis: "#64748b", ink: "#0f172a", surface: "#ffffff" };
}

const ChartTip = ({ active, payload, label, unit }) =>
  active && payload?.length ? (
    <div className="ad-chart-tip">
      {label}
      <b>{payload[0].value.toLocaleString()} {unit}</b>
      {payload[0].payload.signups !== undefined && <span>+{payload[0].payload.signups} joined</span>}
    </div>
  ) : null;

/** Chart with a table toggle so the numbers are never chart-only. */
function ChartPanel({ title, rows, columns, children }) {
  const [table, setTable] = useState(false);
  return (
    <Panel
      title={title}
      aside={
        <button className="ad-icon-btn" onClick={() => setTable(!table)} aria-label={table ? "Show chart" : "Show table"} title={table ? "Show chart" : "Show table"}>
          {table ? <BarChart3 size={15} /> : <Table2 size={15} />}
        </button>
      }
    >
      {table ? (
        <div className="ad-table-wrap">
          <table className="ad-table">
            <thead><tr>{columns.map((c) => <th key={c.key}>{c.label}</th>)}</tr></thead>
            <tbody>{rows.map((r, i) => <tr key={i}>{columns.map((c) => <td key={c.key}>{r[c.key]}</td>)}</tr>)}</tbody>
          </table>
        </div>
      ) : (
        <div style={{ height: 260 }}>{children}</div>
      )}
    </Panel>
  );
}

export default function AdminDashboard() {
  const C = useChartColors();
  const SERIES = C.series;
  const GRID = C.grid;
  const AXIS = { stroke: C.axis, fontSize: 12, tickLine: false, axisLine: false };
  const { data, loading, error, reload } = useAdminQuery("/api/admin/stats");
  const t = data?.totals || {};

  return (
    <>
      <PageHeader eyebrow="Overview" title="How the circle is doing" desc="Live numbers from members, posts and moderation." />

      {error ? <Panel><ErrorBox message={error} onRetry={reload} /></Panel> : (
        <>
          <div className="ad-grid ad-grid-stats">
            <Stat label="Members" icon={Users} value={loading ? "…" : t.members?.toLocaleString()} sub={<><span>+{t.newMembers30 ?? 0} in 30 days · </span><Trend value={t.newMembersTrend} /></>} />
            <Stat label="Online now" icon={Radio} tone="ink" value={loading ? "…" : t.onlineNow} sub={`${t.activeCalls ?? 0} call${t.activeCalls === 1 ? "" : "s"} in progress`} />
            <Stat label="Posts this week" icon={FileText} value={loading ? "…" : t.postsWeek} sub={<Trend value={t.postsTrend} suffix="vs last week" />} />
            <Stat label="Flagged posts" icon={Flag} tone={t.flaggedPosts ? "warn" : undefined} value={loading ? "…" : t.flaggedPosts} sub={<Link to="/admin/flagged">Review queue →</Link>} />
            <Stat label="Open reports" icon={ShieldAlert} tone={t.pendingReports ? "warn" : undefined} value={loading ? "…" : t.pendingReports} sub={<Link to="/admin/reports">Handle reports →</Link>} />
            <Stat label="Calls (7 days)" icon={PhoneCall} value={loading ? "…" : t.calls7d} sub={`${t.suspended ?? 0} suspended members`} />
          </div>

          <div className="ad-grid ad-grid-2">
            <ChartPanel
              title="Members over the last 6 months"
              rows={data?.memberGrowth || []}
              columns={[{ key: "month", label: "Month" }, { key: "members", label: "Total" }, { key: "signups", label: "New" }]}
            >
              {loading ? <SkeletonRows n={4} /> : (
                <ResponsiveContainer>
                  <AreaChart data={data.memberGrowth} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                    <defs>
                      <linearGradient id="adGrowth" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={SERIES} stopOpacity={0.22} />
                        <stop offset="100%" stopColor={SERIES} stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid stroke={GRID} vertical={false} />
                    <XAxis dataKey="month" {...AXIS} />
                    <YAxis {...AXIS} allowDecimals={false} width={44} />
                    <Tooltip content={<ChartTip unit="members" />} cursor={{ stroke: C.ink, strokeOpacity: 0.25 }} />
                    <Area type="monotone" dataKey="members" stroke={SERIES} strokeWidth={2} fill="url(#adGrowth)"
                      dot={{ r: 4, fill: SERIES, stroke: C.surface, strokeWidth: 2 }} activeDot={{ r: 6, stroke: C.surface, strokeWidth: 2 }} />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </ChartPanel>

            <ChartPanel
              title="Posts per day (last 7 days)"
              rows={data?.postActivity || []}
              columns={[{ key: "date", label: "Date" }, { key: "posts", label: "Posts" }]}
            >
              {loading ? <SkeletonRows n={4} /> : (
                <ResponsiveContainer>
                  <BarChart data={data.postActivity} margin={{ top: 8, right: 8, left: -12, bottom: 0 }} barCategoryGap="28%">
                    <CartesianGrid stroke={GRID} vertical={false} />
                    <XAxis dataKey="day" {...AXIS} />
                    <YAxis {...AXIS} allowDecimals={false} width={44} />
                    <Tooltip content={<ChartTip unit="posts" />} cursor={{ fill: C.ink, fillOpacity: 0.06 }} />
                    <Bar dataKey="posts" fill={SERIES} radius={[4, 4, 0, 0]} maxBarSize={36} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </ChartPanel>
          </div>

          <div className="ad-grid ad-grid-2">
            <Panel title="Newest members" aside={<Link to="/admin/members" className="ad-btn ad-btn-ghost ad-btn-sm">All members</Link>}>
              {loading ? <SkeletonRows n={4} /> : !data.recentMembers?.length ? <Empty icon={Users} title="No members yet" /> : (
                <ul className="ad-list">
                  {data.recentMembers.map((m) => (
                    <li key={m._id}>
                      <Avatar user={m} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div className="ad-person-name">{m.name}</div>
                        <div className="ad-person-sub">@{m.username}</div>
                      </div>
                      <span className="ad-person-sub">{timeAgo(m.createdAt)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>

            <Panel title="Waiting for review" aside={<Link to="/admin/reports" className="ad-btn ad-btn-ghost ad-btn-sm">All reports</Link>}>
              {loading ? <SkeletonRows n={4} /> : !data.recentReports?.length ? (
                <Empty icon={ShieldAlert} title="All clear" text="No open reports right now." />
              ) : (
                <ul className="ad-list">
                  {data.recentReports.map((r) => (
                    <li key={r._id}>
                      <Badge tone={r.targetType === "post" ? "warn" : "bad"}>{r.targetType}</Badge>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 13.5, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{r.reason}</div>
                        <div className="ad-person-sub">by {r.reporter?.name || "a member"}{r.targetUser ? ` · about ${r.targetUser.name}` : ""}</div>
                      </div>
                      <span className="ad-person-sub">{timeAgo(r.createdAt)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>
        </>
      )}
    </>
  );
}
