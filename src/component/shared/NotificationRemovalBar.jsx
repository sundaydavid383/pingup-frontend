import { useEffect, useState } from "react";

const NotificationRemovalBar = () => {
  const [timeLeft, setTimeLeft] = useState("");

  useEffect(() => {
    const tick = () => {
      const now = new Date();
      const target = new Date();
      target.setHours(12, 0, 0, 0);
      if (now > target) target.setDate(target.getDate() + 1);
      const diff = target - now;
      const h = Math.floor(diff / 3_600_000);
      const m = Math.floor((diff % 3_600_000) / 60_000);
      const s = Math.floor((diff % 60_000) / 1000);
      setTimeLeft(`${h}h ${m}m ${s}s`);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);

  return (
    <>
      <style>{`
        .gn-removal-bar {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 10px;
          padding: 10px 16px;
          background: var(--pro-surface);
          border: 1px solid var(--pro-border);
          border-radius: var(--pro-radius);
          font-family: var(--pro-font);
          font-size: 13px;
          font-weight: 500;
          color: var(--pro-muted);
          box-shadow: var(--pro-shadow);
          text-align: center;
        }
        .gn-removal-bar svg {
          color: var(--pro-accent);
          flex-shrink: 0;
          animation: gn-tick .8s ease-in-out infinite alternate;
        }
        @keyframes gn-tick {
          from { opacity: 1; }
          to   { opacity: .55; }
        }
        .gn-removal-timer {
          font-weight: 700;
          color: var(--pro-text);
          font-variant-numeric: tabular-nums;
        }
      `}</style>

      <div className="gn-removal-bar">
        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
        <span>
          Read notifications clear at 12:00 PM —&nbsp;
          <span className="gn-removal-timer">{timeLeft}</span>&nbsp;remaining
        </span>
      </div>
    </>
  );
};

export default NotificationRemovalBar;