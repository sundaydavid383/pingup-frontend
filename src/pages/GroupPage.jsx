// /groups/:groupId — a group chat on its own page (phones, notification links).
// /groups/:groupId?join=1 opens the call lobby straight away.
import { useEffect } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import GroupChat from "../component/groups/GroupChat";
import { useMeet } from "../context/MeetContext";
import { useGroups } from "../context/GroupsContext";

export default function GroupPage() {
  const { groupId } = useParams();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const meet = useMeet();
  const { groups } = useGroups();
  const name = groups.find((g) => g._id === groupId)?.name;

  useEffect(() => {
    if (params.get("join") !== "1" || !meet) return;
    const g = groups.find((x) => x._id === groupId);
    if (!g) return; // wait until the group list has loaded
    meet.openMeeting(groupId, { groupName: g.name, video: g.meeting?.kind !== "audio" });
    params.delete("join");
    setParams(params, { replace: true });
  }, [params, groups, groupId, meet, setParams]);

  useEffect(() => {
    document.title = name ? `${name} · SpringsCircle` : "Group · SpringsCircle";
  }, [name]);

  return (
    <div className="gj-page">
      <GroupChat groupId={groupId} onBack={() => (window.history.length > 1 ? navigate(-1) : navigate("/messages?tab=groups"))} />
    </div>
  );
}
