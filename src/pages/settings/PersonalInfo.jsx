import React, { useState } from "react";
import { Download } from "lucide-react";
import toast from "react-hot-toast";
import axiosBase from "../../utils/axiosBase";
import { useAuth } from "../../context/AuthContext";
import { Section, Field, Notice, useSettingsData } from "./shared";

const GENDERS = [
  { value: "", label: "Not set" },
  { value: "male", label: "Male" },
  { value: "female", label: "Female" },
  { value: "non-binary", label: "Non-binary" },
  { value: "prefer-not-to-say", label: "Prefer not to say" },
];

const toDateInput = (d) => (d ? new Date(d).toISOString().slice(0, 10) : "");

export default function PersonalInfo() {
  const { data, merge } = useSettingsData();
  const { user, updateUser } = useAuth();
  const info = data?.personalInfo || {};
  const [f, setF] = useState({ dob: toDateInput(info.dob), gender: info.gender || "", location: info.location || "" });
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [err, setErr] = useState("");
  const dirty = f.dob !== toDateInput(info.dob) || f.gender !== (info.gender || "") || f.location !== (info.location || "");

  const today = new Date().toISOString().slice(0, 10);

  const save = async (e) => {
    e.preventDefault();
    setErr("");
    if (f.dob && f.dob > today) return setErr("Your birthday can’t be in the future.");
    setBusy(true);
    try {
      // Empty values clear the field on the account.
      await axiosBase.put("/api/settings/personal-info", { dob: f.dob || null, gender: f.gender || null, location: f.location.trim() });
      merge("root", { personalInfo: { dob: f.dob || null, gender: f.gender, location: f.location.trim() } });
      if (user) updateUser({ ...user, dob: f.dob || null, gender: f.gender || "", location: f.location.trim() });
      toast.success("Saved");
    } catch (e2) {
      setErr(e2.response?.data?.message || "Couldn’t save your details");
    } finally {
      setBusy(false);
    }
  };

  const exportData = async () => {
    setExporting(true);
    try {
      const { downloadUserDataPdf } = await import("../../utils/exportUserDataPdf");
      downloadUserDataPdf({
        exportedAt: new Date().toISOString(),
        profile: {
          name: user?.name,
          username: user?.username,
          email: data?.account?.email || user?.email,
          bio: user?.bio,
          ...data?.personalInfo,
          interests: data?.interests,
        },
        settings: data?.settings,
      }, user?.username);
      toast.success("Your data PDF has been downloaded");
    } catch (exportError) {
      console.error("Could not export account data:", exportError);
      toast.error("Couldn’t download your data. Please try again.");
    } finally {
      setExporting(false);
    }
  };

  return (
    <>
      <Section eyebrow="Personal" title="About you" desc="Used to personalise your experience. Control who sees it under Privacy.">
        <form className="sc-card" onSubmit={save}>
          <div className="st-grid-2">
            <Field label="Birthday" id="pi-dob">
              <input id="pi-dob" type="date" className="sc-input" max={today} value={f.dob} onChange={(e) => setF({ ...f, dob: e.target.value })} />
            </Field>
            <Field label="Gender" id="pi-gender">
              <select id="pi-gender" className="sc-select" value={f.gender} onChange={(e) => setF({ ...f, gender: e.target.value })}>
                {GENDERS.map((g) => <option key={g.value} value={g.value}>{g.label}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Location" id="pi-loc" hint="City and country, e.g. Lagos, Nigeria">
            <input id="pi-loc" className="sc-input" value={f.location} maxLength={80} onChange={(e) => setF({ ...f, location: e.target.value })} autoComplete="address-level2" />
          </Field>
          {err && <Notice tone="error">{err}</Notice>}
          <button className="sc-btn sc-btn-ember" disabled={busy || !dirty}>{busy ? "Saving…" : "Save changes"}</button>
        </form>
      </Section>

      <Section eyebrow="Your data" title="Download a copy" desc="Your profile details and settings as a formatted PDF.">
        <div className="sc-card">
          <button type="button" className="sc-btn sc-btn-ghost" onClick={exportData} disabled={exporting}>
            <Download size={15} /> {exporting ? "Preparing PDF…" : "Download my data"}
          </button>
        </div>
      </Section>
    </>
  );
}
