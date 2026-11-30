// GroupInfoPanel — details, invite link, members and settings for a group.
import { useState } from "react";
import { X, Link2, Copy, Share2, RefreshCw, UserPlus, Bell, BellOff, LogOut, Trash2, Pencil, Loader2, Shield, MoreHorizontal, Camera } from "lucide-react";
import toast from "react-hot-toast";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { groupsApi, errorText, useGroups } from "../../context/GroupsContext";
import ProfileAvatar from "../shared/ProfileAvatar";
import ActionNotifier from "../shared/ActionNotifier";
import GroupAvatar from "./GroupAvatar";
import PeoplePicker from "./PeoplePicker";

export default function GroupInfoPanel({ group, onClose, onChanged }) {
  const { user } = useAuth();
  const { refresh, patch } = useGroups();
  const navigate = useNavigate();
  const me = String(user?._id);
  const isAdmin = group.myRole === "admin";
  const canEdit = isAdmin || !group.onlyAdminsCanEdit;
  const canAdd = isAdmin || !group.onlyAdminsCanAdd;
  const inviteUrl = group.inviteCode ? `${window.location.origin}/groups/join/${group.inviteCode}` : "";

  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(group.name);
  const [description, setDescription] = useState(group.description || "");
  const [adding, setAdding] = useState(false);
  const [toAdd, setToAdd] = useState([]);
  const [busy, setBusy] = useState("");
  const [menuFor, setMenuFor] = useState(null);
  const [confirm, setConfirm] = useState(null); // { action, run }

  const run = async (key, fn, ok) => {
    setBusy(key);
    try {
      const out = await fn();
      if (ok) toast.success(ok);
      onChanged?.();
      return out;
    } catch (err) {
      toast.error(errorText(err));
      return null;
    } finally {
      setBusy("");
    }
  };

  const saveDetails = async () => {
    if (!name.trim()) return toast.error("The group needs a name.");
    const res = await run("save", () => groupsApi.update(group._id, { name: name.trim(), description: description.trim() }), "Saved");
    if (res) setEditing(false);
  };

  const changePhoto = (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) return toast.error("Choose an image file.");
    const fd = new FormData();
    fd.append("avatar", file);
    run("photo", () => groupsApi.update(group._id, fd), "Group photo updated");
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      toast.success("Invite link copied");
    } catch {
      toast.error("Couldn't copy — select the link and copy it manually.");
    }
  };
  const shareLink = async () => {
    try {
      await navigator.share({ title: group.name, text: `Join "${group.name}" on SpringsCircle`, url: inviteUrl });
    } catch { /* dismissed */ }
  };

  const addPeople = async () => {
    const res = await run("add", () => groupsApi.addMembers(group._id, toAdd.map((p) => p._id)));
    if (!res) return;
    if (res.added?.length) toast.success(`Added ${res.added.map((a) => a.name).join(", ")}`);
    if (res.skipped?.length) {
      toast(`${res.skipped.map((s) => s.name).join(", ")} couldn't be added because of their privacy settings. Send them the invite link instead.`, { icon: "ℹ️", duration: 7000 });
    }
    setToAdd([]);
    setAdding(false);
  };

  const setting = (key, value) => run(key, () => groupsApi.update(group._id, { [key]: value }));

  const toggleMute = async () => {
    const res = await run("mute", () => groupsApi.mute(group._id, !group.muted), group.muted ? "Notifications on" : "Notifications muted");
    if (res) patch(group._id, (g) => ({ ...g, muted: res.muted }));
  };

  const leaveGroup = () =>
    setConfirm({
      action: "leave this group",
      run: async () => {
        const res = await run("leave", () => groupsApi.leave(group._id), "You left the group");
        if (res) { await refresh(); navigate("/messages"); }
      },
    });

  const deleteGroup = () =>
    setConfirm({
      action: "delete this group for everyone",
      run: async () => {
        const res = await run("delete", () => groupsApi.remove(group._id), "Group deleted");
        if (res) { await refresh(); navigate("/messages"); }
      },
    });

  const members = [...(group.members || [])].sort((a, b) => (a.role === b.role ? 0 : a.role === "admin" ? -1 : 1));

  return (
    <aside className="gi" aria-label="Group info">
      <header className="gi-head">
        <h3>Group info</h3>
        <button type="button" className="gc-icon" onClick={onClose} aria-label="Close group info"><X size={18} /></button>
      </header>

      <div className="gi-scroll">
        <section className="gi-hero">
          <div className="gi-photo">
            <GroupAvatar group={group} size={84} />
            {canEdit && (
              <label className="gi-photo-btn" title="Change group photo">
                {busy === "photo" ? <Loader2 size={15} className="pp-spin" /> : <Camera size={15} />}
                <input type="file" accept="image/*" hidden onChange={changePhoto} />
              </label>
            )}
          </div>
          {editing ? (
            <div className="gi-edit">
              <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} aria-label="Group name" />
              <textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} rows={3} placeholder="Description" aria-label="Group description" />
              <div className="gi-edit-actions">
                <button type="button" className="pro-btn pro-btn-secondary pro-btn-sm" onClick={() => { setEditing(false); setName(group.name); setDescription(group.description || ""); }}>Cancel</button>
                <button type="button" className="pro-btn pro-btn-primary pro-btn-sm" onClick={saveDetails} disabled={busy === "save"}>Save</button>
              </div>
            </div>
          ) : (
            <>
              <h2 className="gi-name">{group.name}</h2>
              <p className="gi-meta">Group · {group.memberCount} {group.memberCount === 1 ? "member" : "members"}</p>
              {group.description && <p className="gi-desc">{group.description}</p>}
              {canEdit && (
                <button type="button" className="gi-link-btn" onClick={() => setEditing(true)}><Pencil size={13} /> Edit name and description</button>
              )}
            </>
          )}
        </section>

        {inviteUrl && (
          <section className="gi-sec">
            <h4><Link2 size={15} /> Invite link</h4>
            <p className="gi-hint">Anyone with this link can join the group.</p>
            <div className="gi-invite">
              <input readOnly value={inviteUrl} onFocus={(e) => e.target.select()} aria-label="Invite link" />
              <button type="button" className="gc-icon" onClick={copyLink} aria-label="Copy link" title="Copy"><Copy size={16} /></button>
              {typeof navigator !== "undefined" && navigator.share && (
                <button type="button" className="gc-icon" onClick={shareLink} aria-label="Share link" title="Share"><Share2 size={16} /></button>
              )}
            </div>
            {isAdmin && (
              <button type="button" className="gi-link-btn" onClick={() => setConfirm({ action: "reset the invite link (the old link will stop working)", run: () => run("reset", () => groupsApi.resetInvite(group._id), "New link created") })}>
                <RefreshCw size={13} /> Reset link
              </button>
            )}
          </section>
        )}

        <section className="gi-sec">
          <div className="gi-sec-row">
            <h4>{group.memberCount} {group.memberCount === 1 ? "member" : "members"}</h4>
            {canAdd && !adding && (
              <button type="button" className="pro-btn pro-btn-secondary pro-btn-sm" onClick={() => setAdding(true)}><UserPlus size={14} /> Add people</button>
            )}
          </div>
          {adding && (
            <div className="gi-add">
              <PeoplePicker selected={toAdd} onChange={setToAdd} exclude={(group.members || []).map((m) => m.user._id)} autoFocus />
              <div className="gi-edit-actions">
                <button type="button" className="pro-btn pro-btn-secondary pro-btn-sm" onClick={() => { setAdding(false); setToAdd([]); }}>Cancel</button>
                <button type="button" className="pro-btn pro-btn-primary pro-btn-sm" onClick={addPeople} disabled={!toAdd.length || busy === "add"}>
                  {busy === "add" ? "Adding…" : `Add ${toAdd.length || ""}`}
                </button>
              </div>
            </div>
          )}
          <ul className="gi-members">
            {members.map((m) => {
              const id = String(m.user._id);
              const self = id === me;
              return (
                <li key={id}>
                  <button type="button" className="gi-member" onClick={() => navigate(`/profile/${id}`)}>
                    <ProfileAvatar user={{ _id: m.user._id, name: m.user.name || "User", profilePicUrl: m.user.profilePicUrl, profilePicBackground: m.user.profilePicBackground }} size={36} />
                    <span className="gi-member-text">
                      <span className="gi-member-name">{self ? "You" : m.user.name || m.user.username}</span>
                      {m.user.username && <span className="gi-member-handle">@{m.user.username}</span>}
                    </span>
                    {m.role === "admin" && <span className="gi-role"><Shield size={11} /> Admin</span>}
                  </button>
                  {isAdmin && !self && (
                    <div className="gi-menu-wrap">
                      <button type="button" className="gc-icon" onClick={() => setMenuFor(menuFor === id ? null : id)} aria-label={`Options for ${m.user.name}`}><MoreHorizontal size={16} /></button>
                      {menuFor === id && (
                        <div className="gi-menu" role="menu">
                          <button type="button" role="menuitem" onClick={() => { setMenuFor(null); run("role", () => groupsApi.setAdmin(group._id, id, m.role !== "admin"), m.role === "admin" ? "Admin removed" : "Now an admin"); }}>
                            {m.role === "admin" ? "Remove as admin" : "Make admin"}
                          </button>
                          <button type="button" role="menuitem" className="is-danger" onClick={() => { setMenuFor(null); setConfirm({ action: `remove ${m.user.name} from the group`, run: () => run("remove", () => groupsApi.removeMember(group._id, id), "Removed") }); }}>
                            Remove from group
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>

        {isAdmin && (
          <section className="gi-sec">
            <h4>Group settings</h4>
            <label className="gi-switch">
              <span>
                <strong>Only admins can add people</strong>
                <small>Members can still share the invite link while it's on.</small>
              </span>
              <input type="checkbox" checked={!!group.onlyAdminsCanAdd} onChange={(e) => setting("onlyAdminsCanAdd", e.target.checked)} />
            </label>
            <label className="gi-switch">
              <span>
                <strong>Only admins can edit group info</strong>
                <small>Name, description and photo.</small>
              </span>
              <input type="checkbox" checked={!!group.onlyAdminsCanEdit} onChange={(e) => setting("onlyAdminsCanEdit", e.target.checked)} />
            </label>
            <label className="gi-switch">
              <span>
                <strong>Invite link</strong>
                <small>Turn off to stop new people joining by link.</small>
              </span>
              <input type="checkbox" checked={!!group.inviteEnabled} onChange={(e) => setting("inviteEnabled", e.target.checked)} />
            </label>
          </section>
        )}

        <section className="gi-sec gi-actions">
          <button type="button" className="gi-action" onClick={toggleMute} disabled={busy === "mute"}>
            {group.muted ? <Bell size={16} /> : <BellOff size={16} />} {group.muted ? "Unmute notifications" : "Mute notifications"}
          </button>
          <button type="button" className="gi-action is-danger" onClick={leaveGroup}><LogOut size={16} /> Leave group</button>
          {isAdmin && <button type="button" className="gi-action is-danger" onClick={deleteGroup}><Trash2 size={16} /> Delete group</button>}
        </section>
      </div>

      {confirm && (
        <ActionNotifier
          action={confirm.action}
          onConfirm={() => { const c = confirm; setConfirm(null); c.run(); }}
          onCancel={() => setConfirm(null)}
        />
      )}
    </aside>
  );
}
