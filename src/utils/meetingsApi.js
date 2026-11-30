// utils/meetingsApi.js — thin wrapper over /api/meetings with readable errors.
import axiosBase from "./axiosBase";

const unwrap = async (p) => {
  try {
    const { data } = await p;
    return data;
  } catch (err) {
    const e = new Error(err.response?.data?.message || (navigator.onLine ? "Something went wrong — try again" : "You're offline"));
    e.code = err.response?.data?.code;
    e.status = err.response?.status;
    throw e;
  }
};

export const meetingsApi = {
  list: (scope) => unwrap(axiosBase.get("/api/meetings", { params: { scope } })).then((d) => d.meetings || []),
  get: (id) => unwrap(axiosBase.get(`/api/meetings/${id}`)).then((d) => d.meeting),
  preview: (code) => unwrap(axiosBase.get(`/api/meetings/code/${encodeURIComponent(code)}`)),
  create: (body) => unwrap(axiosBase.post("/api/meetings", body)),
  update: (id, body) => unwrap(axiosBase.patch(`/api/meetings/${id}`, body)).then((d) => d.meeting),
  cancel: (id, reason) => unwrap(axiosBase.post(`/api/meetings/${id}/cancel`, { reason })).then((d) => d.meeting),
  remove: (id) => unwrap(axiosBase.delete(`/api/meetings/${id}`)),
  invite: (id, userIds) => unwrap(axiosBase.post(`/api/meetings/${id}/invites`, { userIds })),
  withdraw: (id, userId) => unwrap(axiosBase.delete(`/api/meetings/${id}/invites/${userId}`)).then((d) => d.meeting),
  respond: (id, response) => unwrap(axiosBase.post(`/api/meetings/${id}/respond`, { response })).then((d) => d.meeting),
  setRole: (id, userId, role) => unwrap(axiosBase.post(`/api/meetings/${id}/roles`, { userId, role })).then((d) => d.meeting),
  removePerson: (id, userId) => unwrap(axiosBase.post(`/api/meetings/${id}/remove`, { userId })).then((d) => d.meeting),
  unban: (id, userId) => unwrap(axiosBase.post(`/api/meetings/${id}/unban`, { userId })).then((d) => d.meeting),
  searchPeople: (q) => unwrap(axiosBase.get("/api/user/search", { params: { q, limit: 8 } })).then((d) => d.users || []),
};

export const meetingLink = (code) => `${window.location.origin}/meet/${code}`;

export const STATUS_LABEL = { scheduled: "Upcoming", live: "Live now", ended: "Ended", cancelled: "Cancelled" };

/** "Today, 3:30 PM" / "Tomorrow, 9:00 AM" / "Tue 3 Dec, 2:00 PM" in the viewer's local time. */
export function formatWhen(date) {
  const d = new Date(date);
  const now = new Date();
  const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(d) - day(now)) / 86400000);
  const time = d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  if (diff === 0) return `Today, ${time}`;
  if (diff === 1) return `Tomorrow, ${time}`;
  if (diff === -1) return `Yesterday, ${time}`;
  return `${d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: d.getFullYear() === now.getFullYear() ? undefined : "numeric" })}, ${time}`;
}

export const formatDuration = (min) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ""}`);
