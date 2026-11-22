import { useState } from "react";
import { X, Loader2 } from "lucide-react";
import toast from "react-hot-toast";
import PeoplePicker from "./PeoplePicker";
import { groupsApi, errorText, useGroups } from "../../context/GroupsContext";

export default function CreateGroupModal({ onClose, onCreated }) {
  const { refresh } = useGroups();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [people, setPeople] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (e) => {
    e.preventDefault();
    if (!name.trim()) {
      setError("Give the group a name.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const res = await groupsApi.create({ name: name.trim(), description: description.trim(), memberIds: people.map((p) => p._id) });
      await refresh();
      if (res.skipped?.length) {
        toast(
          `${res.skipped.map((s) => s.name).join(", ")} couldn't be added because of their privacy settings. Share the group's invite link with them instead.`,
          { icon: "ℹ️", duration: 7000 }
        );
      } else {
        toast.success("Group created");
      }
      onCreated?.(res.group);
    } catch (err) {
      setError(errorText(err, "Couldn't create the group."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="gm-backdrop" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <form className="gm" role="dialog" aria-modal="true" aria-labelledby="gm-title" onSubmit={submit}>
        <header className="gm-head">
          <h2 id="gm-title">New group</h2>
          <button type="button" className="gm-x" onClick={onClose} aria-label="Close" disabled={busy}><X size={18} /></button>
        </header>
        <div className="gm-body">
          <label className="gm-field">
            <span>Group name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="e.g. Youth Fellowship" autoFocus />
          </label>
          <label className="gm-field">
            <span>Description <em>(optional)</em></span>
            <textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} rows={2} placeholder="What is this group for?" />
          </label>
          <div className="gm-field">
            <span>Add people <em>(optional — you can also share an invite link later)</em></span>
            <PeoplePicker selected={people} onChange={setPeople} />
          </div>
          {error && <p className="gm-error" role="alert">{error}</p>}
        </div>
        <footer className="gm-foot">
          <button type="button" className="pro-btn pro-btn-secondary" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="pro-btn pro-btn-primary" disabled={busy || !name.trim()}>
            {busy ? <><Loader2 size={15} className="pp-spin" /> Creating…</> : people.length ? `Create with ${people.length} ${people.length === 1 ? "person" : "people"}` : "Create group"}
          </button>
        </footer>
      </form>
    </div>
  );
}
