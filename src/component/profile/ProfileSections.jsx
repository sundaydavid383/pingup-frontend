// Content sections for the profile page (Profile.jsx).
// Everything here renders only real data from the user/posts API — when a
// field is empty, the section hides (or, on your own profile, invites you to fill it).
import React, { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import moment from "moment";
import {
  Briefcase,
  Church,
  MapPin,
  Home,
  Globe,
  Link as LinkIcon,
  Heart,
  CalendarDays,
  Plus,
  Image as ImageIcon,
  Play,
  Users,
  FileText,
  Sparkles,
} from "lucide-react";
import ProfileAvatar from "../shared/ProfileAvatar";
import formatCount from "../../utils/formatCount";
import { safeUrl } from "../../utils/safeUrl";

/* ── helpers ─────────────────────────────────────────────── */

export const personAvatar = (p, size = 40) => (
  <ProfileAvatar
    user={{
      _id: p?._id,
      name: p?.name || p?.username || "U",
      profilePicUrl: p?.profilePicUrl,
      profilePicBackground: p?.profilePicBackground,
    }}
    size={size}
  />
);

export const websiteHref = (url = "") => {
  const safe = safeUrl(url);
  return safe || "";
};

export const websiteLabel = (url = "") =>
  url.replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/\/$/, "");

const isPublicRelationship = (s) => s && s !== "Prefer not to say";

/* ── Empty state ─────────────────────────────────────────── */

export const EmptyState = ({ icon: Icon = FileText, title, text, action }) => (
  <div className="pf-card pf-empty">
    <div className="pf-empty-icon"><Icon /></div>
    <h3>{title}</h3>
    {text && <p>{text}</p>}
    {action}
  </div>
);

/* ── Profile strength (own profile only) ─────────────────── */

const STRENGTH_ITEMS = [
  { key: "profilePicUrl",  label: "Add a profile photo" },
  { key: "coverPhotoUrl",  label: "Add a cover image" },
  { key: "bio",            label: "Write a short bio" },
  { key: "occupation",     label: "Add your work or title" },
  { key: "currentCity",    label: "Add where you live", alt: "location" },
  { key: "churchName",     label: "Add your church" },
  { key: "interests",      label: "List a few interests" },
  { key: "website",        label: "Add a website" },
];

export const ProfileStrength = ({ user, onEdit }) => {
  const { done, missing } = useMemo(() => {
    const has = (item) => {
      const v = user?.[item.key] ?? (item.alt ? user?.[item.alt] : undefined);
      return Array.isArray(v) ? v.length > 0 : Boolean(v && String(v).trim());
    };
    const missing = STRENGTH_ITEMS.filter((i) => !has(i));
    return { done: STRENGTH_ITEMS.length - missing.length, missing };
  }, [user]);

  if (!missing.length) return null;
  const pct = Math.round((done / STRENGTH_ITEMS.length) * 100);
  const level = pct >= 75 ? "Strong" : pct >= 50 ? "Good" : "Getting started";

  return (
    <section className="pf-card pf-card-pad">
      <div className="pf-card-head">
        <div>
          <h2 className="pf-card-title">Profile strength: {level}</h2>
          <p className="pf-card-sub">
            Complete profiles get more connections and conversations. Only you can see this.
          </p>
        </div>
        <span className="pf-card-title" style={{ fontVariantNumeric: "tabular-nums" }}>{pct}%</span>
      </div>
      <div className="pf-strength-bar" aria-hidden="true">
        <div className="pf-strength-fill" style={{ width: `${pct}%` }} />
      </div>
      <div className="pf-checklist">
        {missing.slice(0, 4).map((item) => (
          <button key={item.key} type="button" className="pf-check" onClick={onEdit}>
            <Plus /> {item.label}
          </button>
        ))}
      </div>
    </section>
  );
};

/* ── Who viewed your profile (own profile only) ──────────── */

export const ProfileInsights = ({ viewers = [], totalViews = 0 }) => {
  const [expanded, setExpanded] = useState(false);
  const list = Array.isArray(viewers) ? [...viewers].reverse() : []; // newest first
  const shown = expanded ? list : list.slice(0, 3);

  return (
    <section className="pf-card pf-card-pad">
      <div className="pf-card-head">
        <div>
          <h2 className="pf-card-title">Who viewed your profile</h2>
          <p className="pf-card-sub">
            {formatCount(totalViews)} {totalViews === 1 ? "profile view" : "profile views"} in total · Private to you
          </p>
        </div>
        {list.length > 3 && (
          <button type="button" className="pf-link" onClick={() => setExpanded((e) => !e)}>
            {expanded ? "Show less" : `See all ${list.length}`}
          </button>
        )}
      </div>

      {list.length === 0 ? (
        <p className="pf-card-sub">No one has viewed your profile yet. Posting regularly helps people find you.</p>
      ) : (
        <div className="pf-viewers">
          {shown.map((v) => (
            <Link key={v._id} to={`/profile/${v._id}`} className="pf-person">
              {personAvatar(v, 40)}
              <div className="pf-person-text">
                <div className="pf-person-name">{v.name || v.username}</div>
                <div className="pf-person-sub">{v.occupation || `@${v.username}`}</div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
};

/* ── At a glance (activity summary from real posts) ──────── */

export const AtAGlance = ({ posts = [] }) => {
  const stats = useMemo(() => {
    const likes = posts.reduce((n, p) => n + (p.likesCount ?? p.recentReactions?.length ?? 0), 0);
    const comments = posts.reduce((n, p) => n + (p.commentsCount ?? p.comments_count ?? 0), 0);
    const since = moment().subtract(30, "days");
    const recent = posts.filter((p) => moment(p.createdAt).isAfter(since)).length;
    const last = posts[0]?.createdAt;
    return { likes, comments, recent, last };
  }, [posts]);

  if (!posts.length) return null;

  return (
    <section className="pf-card pf-card-pad">
      <div className="pf-card-head">
        <h2 className="pf-card-title">At a glance</h2>
        {stats.last && <span className="pf-card-sub">Last posted {moment(stats.last).fromNow()}</span>}
      </div>
      <div className="pf-glance">
        <div className="pf-glance-cell">
          <div className="pf-glance-value">{formatCount(posts.length)}</div>
          <div className="pf-glance-label">Posts shared</div>
        </div>
        <div className="pf-glance-cell">
          <div className="pf-glance-value">{formatCount(stats.recent)}</div>
          <div className="pf-glance-label">In the last 30 days</div>
        </div>
        <div className="pf-glance-cell">
          <div className="pf-glance-value">{formatCount(stats.likes)}</div>
          <div className="pf-glance-label">Likes received</div>
        </div>
        <div className="pf-glance-cell">
          <div className="pf-glance-value">{formatCount(stats.comments)}</div>
          <div className="pf-glance-label">Comments received</div>
        </div>
      </div>
    </section>
  );
};

/* ── About ───────────────────────────────────────────────── */

const Fact = ({ icon: Icon, children, sub }) => (
  <div className="pf-fact">
    <span className="pf-fact-icon"><Icon /></span>
    <span>
      {children}
      {sub && <span className="pf-fact-sub">{sub}</span>}
    </span>
  </div>
);

export const AboutPanel = ({ user, isOwnProfile, onEdit, posts }) => {
  const firstName = (user?.name || "").split(" ")[0] || "This member";
  const lives = user?.currentCity || user?.location;
  const interests = Array.isArray(user?.interests) ? user.interests.filter(Boolean) : [];

  const facts = [
    user?.occupation && <Fact key="work" icon={Briefcase} sub="Work">{user.occupation}</Fact>,
    user?.churchName && (
      <Fact key="church" icon={Church} sub={user.churchRole ? `${user.churchRole}` : "Church"}>
        {user.churchName}
      </Fact>
    ),
    lives && <Fact key="lives" icon={MapPin} sub="Lives in">{lives}</Fact>,
    user?.homeTown && user.homeTown !== lives && <Fact key="from" icon={Home} sub="From">{user.homeTown}</Fact>,
    user?.country && <Fact key="country" icon={Globe} sub="Country">{user.country}</Fact>,
    isPublicRelationship(user?.relationshipStatus) && (
      <Fact key="rel" icon={Heart} sub="Relationship">{user.relationshipStatus}</Fact>
    ),
    user?.website && (
      <Fact key="web" icon={LinkIcon} sub="Website">
        <a href={websiteHref(user.website)} target="_blank" rel="noopener noreferrer">
          {websiteLabel(user.website)}
        </a>
      </Fact>
    ),
    user?.createdAt && (
      <Fact key="joined" icon={CalendarDays} sub="Member since">
        {moment(user.createdAt).format("MMMM YYYY")}
      </Fact>
    ),
  ].filter(Boolean);

  const nothing = !user?.bio && !facts.length && !interests.length;

  return (
    <div className="pf-panel" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {posts && <AtAGlance posts={posts} />}

      {nothing ? (
        <EmptyState
          icon={Sparkles}
          title={isOwnProfile ? "Tell people about yourself" : `${firstName} hasn't added details yet`}
          text={
            isOwnProfile
              ? "Add your work, church, city and interests so people in the community can get to know you."
              : "Check back later. Their posts are the best way to get to know them for now."
          }
          action={
            isOwnProfile && (
              <button type="button" className="pf-btn pf-btn--primary" onClick={onEdit}>
                Complete your profile
              </button>
            )
          }
        />
      ) : (
        <section className="pf-card pf-card-pad">
          <div className="pf-card-head">
            <h2 className="pf-card-title">About {isOwnProfile ? "you" : firstName}</h2>
            {isOwnProfile && (
              <button type="button" className="pf-link" onClick={onEdit}>Edit details</button>
            )}
          </div>

          {user?.bio && (
            <div className="pf-about-section">
              <div className="pf-about-label">Bio</div>
              <p className="pf-about-bio">{user.bio}</p>
            </div>
          )}

          {facts.length > 0 && (
            <div className="pf-about-section">
              <div className="pf-about-label">Details</div>
              <div className="pf-facts">{facts}</div>
            </div>
          )}

          {interests.length > 0 && (
            <div className="pf-about-section">
              <div className="pf-about-label">Interests</div>
              <div className="pf-chips">
                {interests.map((tag) => (
                  <span key={tag} className="pf-chip">{tag}</span>
                ))}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
};

/* ── Media ───────────────────────────────────────────────── */

export const MediaPanel = ({ items, onOpen, isOwnProfile }) => {
  const navigate = useNavigate();

  if (!items.length) {
    return (
      <div className="pf-panel">
        <EmptyState
          icon={ImageIcon}
          title="No photos or videos yet"
          text={isOwnProfile ? "Photos and videos you share in posts will be collected here." : "Photos and videos they share will appear here."}
          action={
            isOwnProfile && (
              <button type="button" className="pf-btn pf-btn--primary" onClick={() => navigate("/create-post")}>
                Share a photo
              </button>
            )
          }
        />
      </div>
    );
  }

  return (
    <div className="pf-panel pf-media-grid">
      {items.map(({ post, file, index }) => (
        <button
          key={`${post._id}-${index}`}
          type="button"
          className="pf-media-tile"
          onClick={() => onOpen(post, index)}
          aria-label={file.type === "video" ? "Open video" : "Open photo"}
        >
          {file.type === "video" ? (
            file.poster ? (
              <img src={file.poster} alt="" loading="lazy" />
            ) : (
              <video src={`${file.url}#t=0.1`} muted playsInline preload="metadata" />
            )
          ) : (
            <img src={file.url} alt="" loading="lazy" draggable={false} />
          )}
          {file.type === "video" && (
            <span className="pf-media-kind"><Play fill="currentColor" /></span>
          )}
        </button>
      ))}
    </div>
  );
};

/* ── Connections ─────────────────────────────────────────── */

export const ConnectionsPanel = ({ connections, loading, isOwnProfile, firstName }) => {
  const navigate = useNavigate();

  if (loading) {
    return (
      <div className="pf-card pf-card-pad pf-panel">
        <div className="pf-people-grid">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="pf-person" style={{ cursor: "default" }}>
              <div className="pf-skel" style={{ width: 40, height: 40, borderRadius: "50%" }} />
              <div style={{ flex: 1 }}>
                <div className="pf-skel" style={{ width: "60%", height: 12, marginBottom: 6 }} />
                <div className="pf-skel" style={{ width: "40%", height: 10 }} />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (!connections.length) {
    return (
      <div className="pf-panel">
        <EmptyState
          icon={Users}
          title="No connections yet"
          text={
            isOwnProfile
              ? "Connect with people from your church and community to grow your circle."
              : `${firstName} hasn't made any connections yet.`
          }
          action={
            isOwnProfile && (
              <button type="button" className="pf-btn pf-btn--primary" onClick={() => navigate("/discover")}>
                Find people
              </button>
            )
          }
        />
      </div>
    );
  }

  return (
    <section className="pf-card pf-card-pad pf-panel">
      <div className="pf-card-head">
        <h2 className="pf-card-title">
          {formatCount(connections.length)} {connections.length === 1 ? "connection" : "connections"}
        </h2>
        {isOwnProfile && (
          <Link to="/connections" className="pf-link">Manage</Link>
        )}
      </div>
      <div className="pf-people-grid">
        {connections.map((c) => (
          <Link key={c._id} to={`/profile/${c._id}`} className="pf-person">
            {personAvatar(c, 40)}
            <div className="pf-person-text">
              <div className="pf-person-name">{c.name}</div>
              <div className="pf-person-sub">{c.occupation || (c.username ? `@${c.username}` : "")}</div>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
};
