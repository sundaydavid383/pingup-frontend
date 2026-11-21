import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import axiosBase from "../utils/axiosBase";
import ProfileAvatar from "./shared/ProfileAvatar";

// Right-panel card: three people you may know, each with the real reason.
export default function PeopleYouMayKnow({ limit = 3 }) {
  const [people, setPeople] = useState(null);
  const navigate = useNavigate();

  useEffect(() => {
    let alive = true;
    axiosBase
      .get("/api/user/suggestions", { params: { limit, seed: `panel-${new Date().toDateString()}` } })
      .then((res) => { if (alive) setPeople(res.data?.suggestions || []); })
      .catch(() => { if (alive) setPeople([]); });
    return () => { alive = false; };
  }, [limit]);

  return (
    <section className="rs-card" aria-label="People you may know">
      <div className="rs-card-head">
        <h2 className="rs-card-title">People you may know</h2>
        <button type="button" className="rs-link" onClick={() => navigate("/discover")}>See all</button>
      </div>

      {people === null ? (
        <div className="pymk-list">
          {[0, 1, 2].map((i) => (
            <div key={i} className="mx-skel"><div className="mx-skel-avatar" style={{ width: 40, height: 40 }} />
              <div className="mx-skel-lines"><div className="mx-skel-line" style={{ width: "55%" }} /><div className="mx-skel-line" style={{ width: "35%" }} /></div>
            </div>
          ))}
        </div>
      ) : people.length === 0 ? (
        <p className="pymk-empty">No suggestions right now. Check back as more people join.</p>
      ) : (
        <div className="pymk-list">
          {people.map((p) => (
            <div key={p._id} className="pymk-row" role="link" tabIndex={0}
              onClick={() => navigate(`/profile/${p._id}`)}
              onKeyDown={(e) => e.key === "Enter" && navigate(`/profile/${p._id}`)}>
              <ProfileAvatar user={p} size={40} />
              <div className="pymk-text">
                <div className="pymk-name">{p.name || p.username}</div>
                <div className="pymk-reason">{p.reason || `@${p.username}`}</div>
              </div>
              <span className="pro-btn pro-btn-secondary pro-btn-sm">View</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
