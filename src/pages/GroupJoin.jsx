// /groups/join/:code — open an invite link.
import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Loader2, Link2Off } from "lucide-react";
import GroupAvatar from "../component/groups/GroupAvatar";
import ProfileAvatar from "../component/shared/ProfileAvatar";
import { groupsApi, errorText, useGroups } from "../context/GroupsContext";
import "../styles/groups.css";

export default function GroupJoin() {
  const { code } = useParams();
  const navigate = useNavigate();
  const { refresh } = useGroups();
  const [group, setGroup] = useState(null);
  const [error, setError] = useState("");
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    groupsApi.previewInvite(code).then(setGroup).catch((err) => setError(errorText(err, "This invite link is no longer valid.")));
  }, [code]);

  const join = async () => {
    setJoining(true);
    try {
      const res = await groupsApi.join(code);
      await refresh();
      navigate(`/groups/${res.groupId}`, { replace: true });
    } catch (err) {
      setError(errorText(err, "Couldn't join the group."));
      setJoining(false);
    }
  };

  return (
    <div className="gj">
      <div className="gj-card">
        {!group && !error && <Loader2 className="pp-spin" />}
        {error && (
          <>
            <Link2Off size={32} style={{ color: "var(--pro-faint)" }} />
            <h1>Can't open this invite</h1>
            <p className="gj-meta">{error}</p>
            <div className="gj-actions">
              <button type="button" className="pro-btn pro-btn-secondary" onClick={() => navigate("/messages?tab=groups")}>Go to messages</button>
            </div>
          </>
        )}
        {group && !error && (
          <>
            <GroupAvatar group={group} size={88} />
            <h1>{group.name}</h1>
            <p className="gj-meta">Group · {group.memberCount} {group.memberCount === 1 ? "member" : "members"}</p>
            {group.description && <p className="gj-desc">{group.description}</p>}
            {group.preview?.length > 0 && (
              <div className="gj-faces" aria-hidden="true">
                {group.preview.map((p) => (
                  <ProfileAvatar key={p._id} user={{ name: p.name || "User", profilePicUrl: p.profilePicUrl, profilePicBackground: p.profilePicBackground }} size={30} />
                ))}
              </div>
            )}
            <div className="gj-actions">
              {group.isMember ? (
                <button type="button" className="pro-btn pro-btn-primary" onClick={() => navigate(`/groups/${group._id}`)}>Open group</button>
              ) : (
                <>
                  <button type="button" className="pro-btn pro-btn-secondary" onClick={() => navigate("/")} disabled={joining}>Not now</button>
                  <button type="button" className="pro-btn pro-btn-primary" onClick={join} disabled={joining}>
                    {joining ? <><Loader2 size={15} className="pp-spin" /> Joining…</> : "Join group"}
                  </button>
                </>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
