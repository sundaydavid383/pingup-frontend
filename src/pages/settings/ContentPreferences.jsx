import React, { useState } from "react";
import toast from "react-hot-toast";
import axiosBase from "../../utils/axiosBase";
import { useAuth } from "../../context/AuthContext";
import { Section, Notice, useSettingsData } from "./shared";

const INTERESTS = [
  "spirituality", "prayer", "bible study", "worship", "youth", "family", "music", "technology",
  "business", "education", "health", "sports", "art", "travel", "food", "news", "missions", "volunteering",
];

export default function ContentPreferences() {
  const { data, merge } = useSettingsData();
  const { user, updateUser } = useAuth();
  const initial = data?.interests || user?.interests || [];
  const [picked, setPicked] = useState(() => new Set(initial));
  const [busy, setBusy] = useState(false);
  const dirty = picked.size !== initial.length || initial.some((i) => !picked.has(i));

  const toggle = (i) => setPicked((s) => {
    const n = new Set(s);
    n.has(i) ? n.delete(i) : n.add(i);
    return n;
  });

  const save = async () => {
    setBusy(true);
    try {
      const interests = [...picked];
      await axiosBase.put("/api/settings/content-preferences", { interests });
      merge("root", { interests });
      if (user) updateUser({ ...user, interests });
      toast.success("Your feed will adapt to these");
    } catch {
      toast.error("Couldn’t save your interests");
    } finally {
      setBusy(false);
    }
  };

  const all = [...new Set([...INTERESTS, ...initial])];
  return (
    <Section eyebrow="Interests" title="What lifts you up?" desc="Pick a few — we use them to suggest people and posts.">
      <div className="sc-card">
        <div className="st-chips">
          {all.map((i) => (
            <button key={i} type="button" className="sc-chip" aria-pressed={picked.has(i)} onClick={() => toggle(i)}>{i}</button>
          ))}
        </div>
        {picked.size === 0 && <Notice>Choose at least one to get better suggestions.</Notice>}
        <div className="st-actions" style={{ marginTop: 16 }}>
          <button className="sc-btn sc-btn-ember" disabled={busy || !dirty} onClick={save}>{busy ? "Saving…" : "Save interests"}</button>
          <span className="sc-row-desc">{picked.size} selected</span>
        </div>
      </div>
    </Section>
  );
}
