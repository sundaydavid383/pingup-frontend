// PeoplePicker — search anyone on SpringsCircle (your connections first) and pick several.
import { useEffect, useMemo, useState } from "react";
import { Search, X, Check, Loader2 } from "lucide-react";
import axiosBase from "../../utils/axiosBase";
import { useAuth } from "../../context/AuthContext";
import ProfileAvatar from "../shared/ProfileAvatar";

export default function PeoplePicker({ selected, onChange, exclude = [], autoFocus }) {
  const { user } = useAuth();
  const [q, setQ] = useState("");
  const [suggested, setSuggested] = useState([]);
  const [results, setResults] = useState(null);
  const [busy, setBusy] = useState(false);
  const excluded = useMemo(() => new Set([String(user?._id), ...exclude.map(String)]), [exclude, user?._id]);
  const picked = useMemo(() => new Set(selected.map((p) => String(p._id))), [selected]);

  // Your network, shown before you type.
  useEffect(() => {
    if (!user?._id) return;
    let alive = true;
    axiosBase
      .get(`api/user/connections?userId=${user._id}`)
      .then((res) => {
        const d = res?.data?.data || {};
        const seen = new Set();
        const list = [...(d.connections || []), ...(d.following || []), ...(d.followers || [])].filter((p) => {
          if (!p?._id || seen.has(String(p._id))) return false;
          seen.add(String(p._id));
          return true;
        });
        if (alive) setSuggested(list);
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [user?._id]);

  // Search everyone.
  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) {
      setResults(null);
      return;
    }
    setBusy(true);
    const t = setTimeout(() => {
      axiosBase
        .get("api/user/search", { params: { q: term, limit: 20 } })
        .then((res) => setResults(res?.data?.users || []))
        .catch(() => setResults([]))
        .finally(() => setBusy(false));
    }, 250);
    return () => clearTimeout(t);
  }, [q]);

  const list = (results ?? suggested).filter((p) => p?._id && !excluded.has(String(p._id)));
  const toggle = (p) => {
    if (picked.has(String(p._id))) onChange(selected.filter((s) => String(s._id) !== String(p._id)));
    else onChange([...selected, { _id: p._id, name: p.name || p.username, username: p.username, profilePicUrl: p.profilePicUrl, profilePicBackground: p.profilePicBackground }]);
  };

  return (
    <div className="pp">
      {selected.length > 0 && (
        <div className="pp-chips">
          {selected.map((p) => (
            <span key={p._id} className="pp-chip">
              <ProfileAvatar user={{ _id: p._id, name: p.name, profilePicUrl: p.profilePicUrl, profilePicBackground: p.profilePicBackground }} size={20} />
              {p.name}
              <button type="button" onClick={() => toggle(p)} aria-label={`Remove ${p.name}`}><X size={12} /></button>
            </span>
          ))}
        </div>
      )}
      <label className="pp-search">
        <Search size={15} />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search anyone by name or username"
          aria-label="Search people"
          autoFocus={autoFocus}
        />
        {busy && <Loader2 size={15} className="pp-spin" />}
      </label>
      <div className="pp-label">{results ? `Results for “${q.trim()}”` : "Your network"}</div>
      <ul className="pp-list" role="listbox" aria-multiselectable="true">
        {list.map((p) => {
          const on = picked.has(String(p._id));
          return (
            <li key={p._id}>
              <button type="button" role="option" aria-selected={on} className={`pp-row${on ? " is-on" : ""}`} onClick={() => toggle(p)}>
                <ProfileAvatar user={{ _id: p._id, name: p.name || p.username || "User", profilePicUrl: p.profilePicUrl, profilePicBackground: p.profilePicBackground }} size={36} />
                <span className="pp-text">
                  <span className="pp-name">{p.name || p.username}</span>
                  {p.username && <span className="pp-handle">@{p.username}</span>}
                </span>
                <span className="pp-check">{on && <Check size={14} />}</span>
              </button>
            </li>
          );
        })}
        {!list.length && (
          <li className="pp-empty">{results ? "No one found." : "Search for anyone to add them."}</li>
        )}
      </ul>
    </div>
  );
}
