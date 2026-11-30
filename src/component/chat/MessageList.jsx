import React, { memo, useMemo, useCallback, useState } from "react";
import { Loader2 } from "lucide-react";
import MessageBubble from "./MessageBubble";
import { buildMessageRows } from "../../utils/chatFormat";

/**
 * The thread.
 *
 * Only responsibility: turn an ordered message array into grouped rows with
 * day separators and an unread boundary. Scrolling, seen-tracking and
 * socket handling live in hooks, so this re-renders cheaply and every
 * bubble is individually memoised.
 */
const MessageList = memo(function MessageList({
  messages,
  myId,
  senderName,
  firstUnreadId,
  showUnreadDivider,
  loadingOlder,
  typing,
  registerMessageRef,
  onOpenMenu,
  onOpenImage,
  onJumpToQuoted,
  onRetry,
  onToggleReaction,
  onJoinMeeting,
}) {
  // Grouping is recomputed only when the message list itself changes — not
  // on every typing tick, which is what the old day-grouping did.
  const rows = useMemo(
    () => buildMessageRows(messages, myId),
    [messages, myId]
  );

  return (
    <div className="cv-thread">
      {loadingOlder && (
        <div className="cv-loading-older" role="status">
          <Loader2 size={14} className="cv-spin" style={{ animation: "spin 1s linear infinite" }} />
          Loading earlier messages…
        </div>
      )}

      {rows.map(({ message, dayLabel, isGroupStart, isGroupEnd, sentByMe }) => {
        const id = String(message._id);
        const atUnread = showUnreadDivider && firstUnreadId && id === String(firstUnreadId);

        return (
          <React.Fragment key={id}>
            {dayLabel && <div className="cv-day">{dayLabel}</div>}
            {atUnread && (
              <div className="cv-unread" role="separator">
                Unread messages
              </div>
            )}
            <MessageBubble
              message={message}
              myId={myId}
              senderName={senderName}
              sentByMe={sentByMe}
              isGroupStart={isGroupStart}
              isGroupEnd={isGroupEnd}
              registerRef={registerMessageRef}
              onOpenMenu={onOpenMenu}
              onOpenImage={onOpenImage}
              onJumpToQuoted={onJumpToQuoted}
              onRetry={onRetry}
              onToggleReaction={onToggleReaction}
              onJoinMeeting={onJoinMeeting}
            />
          </React.Fragment>
        );
      })}

      {typing && (
        <div className="cv-typing" role="status" aria-label={`${senderName || "They"} are typing`}>
          <span />
          <span />
          <span />
        </div>
      )}
    </div>
  );
});

export default MessageList;

/** Skeleton shown while the first page loads. */
export function ThreadSkeleton() {
  const rows = [
    { out: false, w: 180 },
    { out: true, w: 120 },
    { out: true, w: 210 },
    { out: false, w: 260 },
    { out: false, w: 150 },
    { out: true, w: 190 },
    { out: false, w: 230 },
  ];
  return (
    <div className="cv-skel" aria-hidden="true">
      {rows.map((r, i) => (
        <div key={i} className={`cv-skel-row${r.out ? " is-out" : ""}`}>
          <div className="cv-skel-bubble" style={{ width: r.w, maxWidth: "76%" }} />
        </div>
      ))}
    </div>
  );
}
