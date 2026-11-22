// GroupsContext — the signed-in user's groups, kept live over the socket.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import axiosBase from "../utils/axiosBase";
import { useAuth } from "./AuthContext";
import { useSocket } from "./SocketContext";

const GroupsContext = createContext(null);

export const groupsApi = {
  list: () => axiosBase.get("api/groups").then((r) => r.data.groups || []),
  get: (id) => axiosBase.get(`api/groups/${id}`).then((r) => r.data.group),
  create: (body) => axiosBase.post("api/groups", body).then((r) => r.data),
  update: (id, body) => axiosBase.patch(`api/groups/${id}`, body).then((r) => r.data),
  remove: (id) => axiosBase.delete(`api/groups/${id}`).then((r) => r.data),
  addMembers: (id, userIds) => axiosBase.post(`api/groups/${id}/members`, { userIds }).then((r) => r.data),
  removeMember: (id, userId) => axiosBase.delete(`api/groups/${id}/members/${userId}`).then((r) => r.data),
  leave: (id) => axiosBase.delete(`api/groups/${id}/members/me`).then((r) => r.data),
  setAdmin: (id, userId, admin) => axiosBase.post(`api/groups/${id}/admins/${userId}`, { admin }).then((r) => r.data),
  resetInvite: (id) => axiosBase.post(`api/groups/${id}/invite/reset`).then((r) => r.data),
  previewInvite: (code) => axiosBase.get(`api/groups/join/${code}`).then((r) => r.data.group),
  join: (code) => axiosBase.post(`api/groups/join/${code}`).then((r) => r.data),
  messages: (id, before) =>
    axiosBase.get(`api/groups/${id}/messages`, { params: before ? { before } : {} }).then((r) => r.data),
  send: (id, body) => axiosBase.post(`api/groups/${id}/messages`, body).then((r) => r.data.message),
  deleteMessage: (id, messageId) => axiosBase.delete(`api/groups/${id}/messages/${messageId}`).then((r) => r.data),
  markRead: (id) => axiosBase.post(`api/groups/${id}/read`).catch(() => {}),
  mute: (id, muted) => axiosBase.post(`api/groups/${id}/mute`, { muted }).then((r) => r.data),
};

export const errorText = (err, fallback = "Something went wrong. Please try again.") =>
  err?.response?.data?.error || err?.response?.data?.message || fallback;

export function GroupsProvider({ children }) {
  const { user } = useAuth();
  const { socket } = useSocket() || {};
  const [groups, setGroups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const openGroupRef = useRef(null); // group currently on screen (its messages count as read)

  const refresh = useCallback(async () => {
    if (!user?._id) return;
    try {
      const list = await groupsApi.list();
      setGroups(list);
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [user?._id]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const patch = useCallback((groupId, fn) => {
    setGroups((prev) => {
      const i = prev.findIndex((g) => g._id === groupId);
      if (i < 0) return prev;
      const next = [...prev];
      next[i] = fn(next[i]);
      return next;
    });
  }, []);

  useEffect(() => {
    if (!socket) return;
    const onMessage = ({ groupId, message, lastMessage }) => {
      const mine = String(message?.sender?._id || "") === String(user?._id);
      const counts = message.type !== "system" && !mine && openGroupRef.current !== groupId;
      setGroups((prev) => {
        const i = prev.findIndex((g) => g._id === groupId);
        if (i < 0) {
          refresh();
          return prev;
        }
        const g = { ...prev[i], lastMessage, updatedAt: message.createdAt, unread: (prev[i].unread || 0) + (counts ? 1 : 0) };
        return [g, ...prev.slice(0, i), ...prev.slice(i + 1)];
      });
      window.dispatchEvent(new CustomEvent("group:message", { detail: { groupId, message } }));
    };
    const onUpdated = ({ groupId }) => {
      refresh();
      window.dispatchEvent(new CustomEvent("group:updated", { detail: { groupId } }));
    };
    const onRemoved = ({ groupId, reason }) => {
      setGroups((prev) => prev.filter((g) => g._id !== groupId));
      window.dispatchEvent(new CustomEvent("group:removed", { detail: { groupId, reason } }));
    };
    const onRead = ({ groupId }) => patch(groupId, (g) => ({ ...g, unread: 0 }));
    const onDeleted = (detail) => window.dispatchEvent(new CustomEvent("group:message-deleted", { detail }));
    const onMeetState = ({ groupId, meeting }) => {
      patch(groupId, (g) => ({ ...g, meeting }));
      window.dispatchEvent(new CustomEvent("group:meeting", { detail: { groupId, meeting } }));
    };
    socket.on("group:message", onMessage);
    socket.on("group:updated", onUpdated);
    socket.on("group:removed", onRemoved);
    socket.on("group:read", onRead);
    socket.on("group:message-deleted", onDeleted);
    socket.on("meet:state", onMeetState);
    const onReconnect = () => refresh();
    window.addEventListener("socketReconnected", onReconnect);
    return () => {
      socket.off("group:message", onMessage);
      socket.off("group:updated", onUpdated);
      socket.off("group:removed", onRemoved);
      socket.off("group:read", onRead);
      socket.off("group:message-deleted", onDeleted);
      socket.off("meet:state", onMeetState);
      window.removeEventListener("socketReconnected", onReconnect);
    };
  }, [socket, user?._id, refresh, patch]);

  const markRead = useCallback(
    (groupId) => {
      patch(groupId, (g) => ({ ...g, unread: 0 }));
      groupsApi.markRead(groupId);
    },
    [patch]
  );

  const setOpenGroup = useCallback((groupId) => {
    openGroupRef.current = groupId || null;
  }, []);

  const totalUnread = useMemo(() => groups.reduce((n, g) => n + (g.muted ? 0 : g.unread || 0), 0), [groups]);

  const value = useMemo(
    () => ({ groups, loading, failed, refresh, markRead, setOpenGroup, totalUnread, patch }),
    [groups, loading, failed, refresh, markRead, setOpenGroup, totalUnread, patch]
  );
  return <GroupsContext.Provider value={value}>{children}</GroupsContext.Provider>;
}

export const useGroups = () => useContext(GroupsContext) || { groups: [], loading: false, totalUnread: 0, refresh() {}, markRead() {}, setOpenGroup() {}, patch() {} };
