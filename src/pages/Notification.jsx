import { useEffect, useRef } from "react";
import { useAuth } from "../context/AuthContext";
import NotificationSkeleton from "../component/NotificationSkeleton";
import NotificationRemovalBar from "../component/shared/NotificationRemovalBar";
import MediumSidebarToggle from "../component/shared/MediumSidebarToggle";
import RightSidebar from "../component/RightSidebar";
import CategoryNotifications from "../component/CategoryNotifications";
import { useNotificationContext } from "../context/NotificationContext";

const Notification = () => {
  const { loadingNotifications } = useAuth();
  const { activeNotifications, unreadCountByCategory } = useNotificationContext();
  const prevCountRef = useRef(0);

  useEffect(() => {
    prevCountRef.current = activeNotifications?.length || 0;
  }, [activeNotifications]);

  const hasUnread = Object.values(unreadCountByCategory).some((c) => c > 0);

  return (
    <div className="nt-page">
      {/* ── Main notification column ── */}
      <div className="nt-main">
       <div className="nt-wrap">
        {loadingNotifications ? (
          <NotificationSkeleton />
        ) : (
          <CategoryNotifications />
        )}

        {hasUnread && !loadingNotifications && (
          <div style={{ position: "sticky", bottom: 16, zIndex: 10, marginTop: 12 }}>
            <NotificationRemovalBar />
          </div>
        )}
       </div>
      </div>

      {/*
       * RightSidebar renders an <aside className="hidden lg:flex w-[330px]">
       * That aside is 0px wide on < lg (hidden), 330px wide on lg+.
       * The flex row above means the notification column naturally fills
       * whatever space remains after the aside takes its 330px.
       * No margin-right hacks needed — flexbox handles it.
       */}
      <RightSidebar />

      <MediumSidebarToggle />
    </div>
  );
};

export default Notification;