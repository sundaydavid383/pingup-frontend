import { Users } from "lucide-react";

/** Group photo, or the group's initials on a theme-tinted tile. */
export default function GroupAvatar({ group, size = 44 }) {
  const name = (group?.name || "").trim();
  const initials = name
    ? name.split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase()
    : "";
  const style = { width: size, height: size, fontSize: Math.round(size * 0.36) };
  if (group?.avatarUrl) {
    return <img className="ga" src={group.avatarUrl} alt="" style={style} loading="lazy" />;
  }
  return (
    <span className="ga ga-fallback" style={style} aria-hidden="true">
      {initials || <Users size={Math.round(size * 0.45)} />}
    </span>
  );
}
