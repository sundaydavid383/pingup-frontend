import React, { useState, useCallback } from "react";
import axiosBase from "../../utils/axiosBase";
import { Section, Row, Toggle, Segment, useAutoSave, useSettingsData, AUDIENCE } from "./shared";

const AUDIENCE_ROWS = [
  { key: "profileVisibility", label: "Profile & posts", desc: "Who can see your profile and posts" },
  { key: "storyVisibility", label: "Stories", desc: "Who can view your stories" },
  { key: "whoCanMessage", label: "Messages", desc: "Who can start a chat or call you" },
  { key: "whoCanComment", label: "Comments", desc: "Who can comment on your posts" },
];

const TOGGLES = [
  { key: "showOnlineStatus", label: "Show when I’m online", desc: "Others see a green dot when you’re active" },
  { key: "showLastSeen", label: "Show last seen", desc: "“Active 5 min ago” on your chats" },
  { key: "readReceipts", label: "Read receipts", desc: "Let people know when you’ve read their messages" },
  { key: "allowFindByEmail", label: "Find me by email", desc: "People with your email can find your profile" },
  { key: "showEmail", label: "Show email on profile" },
  { key: "showDob", label: "Show birthday on profile" },
];

const DEFAULTS = {
  profileVisibility: "public", storyVisibility: "public", whoCanMessage: "public", whoCanComment: "public",
  showOnlineStatus: true, showLastSeen: true, readReceipts: true, allowFindByEmail: true, showEmail: false, showDob: false,
};

export default function PrivacySafety() {
  const { data, merge } = useSettingsData();
  const [p, setP] = useState(() => ({ ...DEFAULTS, ...(data?.settings?.privacySettings || {}) }));

  const save = useCallback(async (body) => {
    await axiosBase.put("/api/settings/privacy", body);
    merge("privacySettings", body);
  }, [merge]);
  const { status, queue } = useAutoSave(save);

  const set = (key, value) => {
    const prev = p[key];
    setP((s) => ({ ...s, [key]: value }));
    queue({ [key]: value }, () => setP((s) => ({ ...s, [key]: prev })));
  };

  return (
    <>
      <Section eyebrow="Privacy" title="Who can reach you" desc="“Connections” means people you’ve connected with." status={status}>
        <div className="sc-card">
          {AUDIENCE_ROWS.map((r) => (
            <div key={r.key} className="sc-row st-row-stack">
              <div>
                <div className="sc-row-label">{r.label}</div>
                <div className="sc-row-desc">{r.desc}</div>
              </div>
              <Segment label={r.label} options={AUDIENCE} value={p[r.key]} onChange={(v) => set(r.key, v)} />
            </div>
          ))}
        </div>
      </Section>

      <Section eyebrow="Visibility" title="Activity & profile details">
        <div className="sc-card">
          {TOGGLES.map((t) => (
            <Row key={t.key} label={t.label} desc={t.desc}>
              <Toggle label={t.label} checked={!!p[t.key]} onChange={(v) => set(t.key, v)} />
            </Row>
          ))}
        </div>
      </Section>
    </>
  );
}
