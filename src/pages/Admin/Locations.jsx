import React, { useMemo, useState } from "react";
import { MapPinOff, Globe2, Building2, Network, Trash2, Plus } from "lucide-react";
import axiosBase from "../../utils/axiosBase";
import { useAdmin } from "../../component/Admin/AdminGate";
import {
  PageHeader, Panel, Badge, Confirm, Empty, ErrorBox, SkeletonRows, Tabs,
  useAdminQuery, useToast, timeAgo, notifyChanged, errMsg,
} from "../../component/Admin/ui";

const KINDS = {
  country: { label: "Country", icon: Globe2, placeholder: "e.g. Nigeria", hint: "Matches the country on a member’s profile and the one their device reports at sign-in." },
  city: { label: "City", icon: Building2, placeholder: "e.g. Lagos", hint: "Matches the city a member’s device reports. Use the exact city name." },
  ip: { label: "IP address", icon: Network, placeholder: "e.g. 102.89.34.10 or 102.89.*", hint: "Blocks one address, or a whole range when it ends in * (e.g. 102.89.*). Works even for people who hide their location." },
};

const DURATIONS = [
  { value: "24", label: "24 hours" },
  { value: "168", label: "7 days" },
  { value: "720", label: "30 days" },
  { value: "0", label: "Permanent" },
];

export default function Locations() {
  const admin = useAdmin();
  const canEdit = admin?.role === "admin";
  const { data, loading, error, reload } = useAdminQuery("/api/admin/locations", {});
  const { show, node } = useToast();

  const [kind, setKind] = useState("country");
  const [value, setValue] = useState("");
  const [hours, setHours] = useState("0");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(null);

  const blocks = data?.blocks || [];
  const insights = data?.insights || { countries: [], cities: [] };
  const blockedSet = useMemo(
    () => new Set(blocks.filter((b) => b.active).map((b) => `${b.kind}:${b.value}`)),
    [blocks]
  );

  const add = async (e) => {
    e?.preventDefault();
    if (!value.trim()) return;
    setSaving(true);
    try {
      const r = await axiosBase.post("/api/admin/locations", { kind, value: value.trim(), durationHours: Number(hours), reason });
      const n = r.data.affected;
      show(n == null ? "IP block added" : `Blocked — ${n} member${n === 1 ? "" : "s"} affected`);
      setValue("");
      setReason("");
      reload();
      notifyChanged();
    } catch (err) {
      show(errMsg(err), "error");
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    try {
      await axiosBase.delete(`/api/admin/locations/${removing._id}`);
      show("Block removed");
      reload();
      notifyChanged();
    } catch (err) {
      show(errMsg(err), "error");
    }
  };

  const pick = (k, label) => {
    setKind(k);
    setValue(label);
    document.getElementById("loc-value")?.focus();
  };

  const KindIcon = KINDS[kind].icon;

  return (
    <>
      <PageHeader
        eyebrow="Safety"
        title="Location blocks"
        desc="Stop sign-ups, sign-ins and activity from a country, a city or a network. Admins and moderators are never blocked."
      />

      <div className="ad-grid ad-grid-2">
        <Panel title={canEdit ? "Add a block" : "Add a block (admins only)"}>
          <form onSubmit={add} className="ad-form">
            <Tabs
              value={kind}
              onChange={(k) => { setKind(k); setValue(""); }}
              options={Object.entries(KINDS).map(([k, v]) => ({ value: k, label: v.label }))}
            />
            <label className="ad-field">
              <span>{KINDS[kind].label}</span>
              <div className="ad-search">
                <KindIcon size={16} />
                <input
                  id="loc-value"
                  className="ad-input"
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                  placeholder={KINDS[kind].placeholder}
                  disabled={!canEdit}
                  maxLength={120}
                />
              </div>
              <small className="ad-hint">{KINDS[kind].hint}</small>
            </label>

            <label className="ad-field">
              <span>How long</span>
              <div className="ad-duration">
                {DURATIONS.map((d) => (
                  <button key={d.value} type="button" className={hours === d.value ? "is-on" : ""} onClick={() => setHours(d.value)} disabled={!canEdit}>
                    {d.label}
                  </button>
                ))}
              </div>
            </label>

            <label className="ad-field">
              <span>Reason (shown to people who are blocked)</span>
              <input className="ad-input" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="Optional" disabled={!canEdit} />
            </label>

            <button type="submit" className="ad-btn ad-btn-danger" disabled={!canEdit || saving || !value.trim()}>
              <Plus size={15} /> {saving ? "Adding…" : `Block this ${KINDS[kind].label.toLowerCase()}`}
            </button>
          </form>
        </Panel>

        <Panel title="Where members are">
          {loading && !data ? <SkeletonRows n={5} /> : (
            <>
              <div className="ad-person-sub" style={{ marginBottom: 8 }}>Countries — tap to fill the form</div>
              <div className="ad-chips">
                {insights.countries.length ? insights.countries.map((c) => (
                  <button
                    key={c.value}
                    type="button"
                    className={`ad-chip${blockedSet.has(`country:${c.value}`) ? " is-blocked" : ""}`}
                    onClick={() => canEdit && pick("country", c.label)}
                  >
                    {c.label} <em>{c.members}</em>
                  </button>
                )) : <span className="ad-person-sub">No location data yet.</span>}
              </div>
              <div className="ad-person-sub" style={{ margin: "16px 0 8px" }}>Cities</div>
              <div className="ad-chips">
                {insights.cities.length ? insights.cities.map((c) => (
                  <button
                    key={c.value}
                    type="button"
                    className={`ad-chip${blockedSet.has(`city:${c.value}`) ? " is-blocked" : ""}`}
                    onClick={() => canEdit && pick("city", c.label)}
                    title={c.country}
                  >
                    {c.label} <em>{c.members}</em>
                  </button>
                )) : <span className="ad-person-sub">No city data yet.</span>}
              </div>
            </>
          )}
        </Panel>
      </div>

      <Panel title="Active and past blocks" flush>
        {error ? <ErrorBox message={error} onRetry={reload} /> : loading && !data ? <SkeletonRows /> : !blocks.length ? (
          <Empty icon={MapPinOff} title="No location blocks" text="Everyone can reach SpringsCircle from anywhere right now." />
        ) : (
          <div className="ad-table-wrap">
            <table className="ad-table">
              <thead>
                <tr><th>Blocked</th><th>Type</th><th>Status</th><th className="hide-sm">Reason</th><th className="hide-sm">Added</th><th /></tr>
              </thead>
              <tbody>
                {blocks.map((b) => {
                  const Icon = KINDS[b.kind]?.icon || Globe2;
                  return (
                    <tr key={b._id}>
                      <td><span className="ad-person-name"><Icon size={14} style={{ verticalAlign: -2, marginRight: 6 }} />{b.label || b.value}</span></td>
                      <td>{KINDS[b.kind]?.label}</td>
                      <td>
                        {b.active
                          ? <Badge tone="bad">{b.expiresAt ? `until ${new Date(b.expiresAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}` : "permanent"}</Badge>
                          : <Badge tone="dim">expired</Badge>}
                      </td>
                      <td className="hide-sm">{b.reason || "—"}</td>
                      <td className="hide-sm">{timeAgo(b.createdAt)}{b.createdBy?.name ? ` · ${b.createdBy.name}` : ""}</td>
                      <td style={{ textAlign: "right" }}>
                        {canEdit && (
                          <button className="ad-btn ad-btn-ghost ad-btn-sm" onClick={() => setRemoving(b)}><Trash2 size={13} /> Unblock</button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Confirm
        open={!!removing}
        title={`Unblock ${removing?.label || removing?.value}?`}
        text="People there can sign up and sign in again straight away."
        confirmLabel="Unblock"
        onCancel={() => setRemoving(null)}
        onConfirm={async () => { await remove(); setRemoving(null); }}
      />
      {node}
    </>
  );
}
