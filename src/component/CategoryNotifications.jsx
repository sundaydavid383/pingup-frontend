import { useMemo, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import moment from 'moment';
import '../styles/notifications.css';
import { Bell, Mail, MessageCircle, User, Phone, Home, Trash2, CheckCheck } from 'lucide-react';
import { useNotificationContext, READ_ON_VIEW_CATEGORIES } from '../context/NotificationContext';

const CategoryNotifications = () => {
  const {
    NOTIFICATION_CATEGORIES,
    CATEGORY_LABELS,
    activeCategory,
    setActiveCategory,
    activeNotifications,
    unreadCountByCategory,
    markAsRead,
    deleteNotification,
    markCategoryAsRead,
    deleteCategoryNotifications,
  } = useNotificationContext();

  // Declared before the effect below, which lists it as a dependency.
  const sortedActiveNotifications = useMemo(() => {
    return [...activeNotifications].sort((a, b) => {
      if (a.isRead === b.isRead) return new Date(b.createdAt) - new Date(a.createdAt);
      return a.isRead ? 1 : -1;
    });
  }, [activeNotifications]);

  const VIEW_READ_DELAY_MS = 1200; // must stay visibly in view this long before it counts
const itemRefs = useRef(new Map());
const visibleTimers = useRef(new Map());
const observerRef = useRef(null);

useEffect(() => {
  if (!READ_ON_VIEW_CATEGORIES.has(activeCategory)) return;

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        const id = entry.target.dataset.notifId;
        if (!id) return;

        if (entry.isIntersecting) {
          if (visibleTimers.current.has(id)) return;
          const timer = setTimeout(() => {
            markAsRead(id);
            visibleTimers.current.delete(id);
          }, VIEW_READ_DELAY_MS);
          visibleTimers.current.set(id, timer);
        } else {
          const timer = visibleTimers.current.get(id);
          if (timer) {
            clearTimeout(timer);
            visibleTimers.current.delete(id);
          }
        }
      });
    },
    { threshold: 0.6 }
  );

  observerRef.current = observer;
  itemRefs.current.forEach((el) => el && observer.observe(el));

  return () => {
    observer.disconnect();
    visibleTimers.current.forEach(clearTimeout);
    visibleTimers.current.clear();
  };
}, [activeCategory, sortedActiveNotifications, markAsRead]); 

  const categoryConfig = {
    [NOTIFICATION_CATEGORIES.INBOX]:     { icon: Home          },
    [NOTIFICATION_CATEGORIES.COMMENTS]:  { icon: MessageCircle },
    [NOTIFICATION_CATEGORIES.FOLLOWING]: { icon: User          },
    [NOTIFICATION_CATEGORIES.CALLS]:     { icon: Phone         },
    [NOTIFICATION_CATEGORIES.PROFILE]:   { icon: User          },
    [NOTIFICATION_CATEGORIES.MESSAGES]:  { icon: Mail          },
  };

  const navigate = useNavigate();
  // In-app links navigate without reloading the app; outside links open normally.
  const handleNotificationClick = (notif) => {
    if (!notif.isRead) markAsRead(notif._id);
    if (!notif.link) return;
    if (notif.link.startsWith('/')) navigate(notif.link);
    else window.open(notif.link, '_blank', 'noopener');
  };
  const totalUnread = Object.values(unreadCountByCategory).reduce((a, b) => a + (b || 0), 0);

  const CatIcon = ({ cat, size = 18 }) => {
    const Ic = categoryConfig[cat]?.icon || Bell;
    return <Ic size={size} />;
  };

  // Overlapping avatar chips for grouped notifications (e.g. "A and 4 others").
  const AvatarStack = ({ entities = [] }) => {
    const shown = entities.slice(0, 3);
    if (!shown.length) return null;
    return (
      <div className="gn-avatars" aria-hidden="true">
        {shown.map((e, i) => (
          <span
            key={e.id || i}
            className="gn-avatar"
            style={{ marginLeft: i === 0 ? 0 : -8, zIndex: shown.length - i }}
            title={e.name}
          >
            {e.image ? (
              <img src={e.image} alt="" onError={(ev) => { ev.currentTarget.style.display = 'none'; }} />
            ) : (
              <span className="gn-avatar-fallback">{(e.name || '?').charAt(0).toUpperCase()}</span>
            )}
          </span>
        ))}
      </div>
    );
  };

  return (
    <>

      <div className="gn-root">
        {/* Header */}
        <div className="gn-header">
          <div>
            <h1 className="gn-title">Notifications</h1>
            <p className="gn-sub">{totalUnread > 0 ? `${totalUnread} unread` : "You're all caught up"}</p>
          </div>
          {unreadCountByCategory[activeCategory] > 0 && (
            <button className="gn-mark-btn" onClick={() => markCategoryAsRead(activeCategory)}>
              <CheckCheck size={15} />
              Mark all read
            </button>
          )}
        </div>

        {/* Tabs */}
        <div className="gn-tabs">
          {Object.values(NOTIFICATION_CATEGORIES).map((cat) => {
            const count = unreadCountByCategory[cat] || 0;
            return (
              <button
                key={cat}
                className={`gn-tab${activeCategory === cat ? ' active' : ''}`}
                onClick={() => setActiveCategory(cat)}
                title={CATEGORY_LABELS[cat]}
                aria-label={`${CATEGORY_LABELS[cat]}${count > 0 ? `, ${count} unread` : ''}`}
              >
                <CatIcon cat={cat} size={17} />
                <span className="gn-tab-label">{CATEGORY_LABELS[cat]}</span>
                {count > 0 && <span className="gn-badge" aria-hidden="true">{count}</span>}
              </button>
            );
          })}
        </div>

        {/* List */}
        <div className="gn-list">
          {sortedActiveNotifications.length > 0 ? (
            sortedActiveNotifications.map((notif) => (
              <div
  key={notif._id}
  ref={(el) => {
    if (el) {
      itemRefs.current.set(notif._id, el);
      if (READ_ON_VIEW_CATEGORIES.has(activeCategory) && !notif.isRead && observerRef.current) {
        observerRef.current.observe(el);
      }
    } else {
      itemRefs.current.delete(notif._id);
    }
  }}
  data-notif-id={notif._id}
  className={`gn-item${!notif.isRead ? ' unread' : ''}`}
  onClick={() => handleNotificationClick(notif)}
>
                <div className="gn-item-row">
                  {notif.entities && notif.entities.length > 0 ? (
                    <AvatarStack entities={notif.entities} />
                  ) : (
                    <div className="gn-icon-wrap">
                      <CatIcon cat={activeCategory} size={18} />
                    </div>
                  )}
                  <div className="gn-text">
                    <p className="gn-msg">{notif.text}</p>
                    <span className="gn-time" title={new Date(notif.createdAt).toLocaleString()}>{moment(notif.createdAt).fromNow()}</span>
                  </div>
                  {notif.count > 1 && <span className="gn-count" title={`${notif.count} people`}>{notif.count}</span>}
                  {!notif.isRead && <span className="gn-dot" />}
                </div>
                <div className="gn-actions">
                  {!notif.isRead && (
                    <button
                      className="gn-act-btn gn-act-read"
                      onClick={(e) => { e.stopPropagation(); markAsRead(notif._id); }}
                    >
                      Mark read
                    </button>
                  )}
                  <button
                    className="gn-act-btn gn-act-del"
                    onClick={(e) => { e.stopPropagation(); deleteNotification(notif._id); }}
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))
          ) : (
            <div className="gn-empty">
              <span className="gn-empty-icon"><Bell size={22} /></span>
              <p className="gn-empty-title">
                No {CATEGORY_LABELS[activeCategory]?.toLowerCase()} notifications
              </p>
              <p className="gn-empty-sub">You'll see them here when they arrive</p>
            </div>
          )}
        </div>

        {/* Footer */}
        {sortedActiveNotifications.length > 0 && (
          <div className="gn-footer">
            <button
              className="gn-footer-btn"
              onClick={() => {
                if (window.confirm(`Clear all ${CATEGORY_LABELS[activeCategory]?.toLowerCase()} notifications?`)) {
                  deleteCategoryNotifications(activeCategory);
                }
              }}
            >
              <Trash2 size={15} />
              Clear {CATEGORY_LABELS[activeCategory]?.toLowerCase()}
            </button>
          </div>
        )}
      </div>
    </>
  );
};

export default CategoryNotifications;