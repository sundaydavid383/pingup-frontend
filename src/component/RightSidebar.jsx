// src/component/RightSidebar.jsx — the right-hand panel on wide screens.
import React from "react";
import { Link } from "react-router-dom";
import RecentMessages from "./RecentMessages";
import PeopleYouMayKnow from "./PeopleYouMayKnow";
import { useSupportChat } from "../context/SupportChatContext";

export const RightPanelContent = () => {
  const { setSupportOpen } = useSupportChat();
  return (
    <>
      <PeopleYouMayKnow />
      <RecentMessages />
      <footer className="rs-foot">
        <Link to="/about">About</Link> · <Link to="/community">Community</Link> ·{" "}
        <button type="button" onClick={() => setSupportOpen(true)}>Help</button>
        <div>© {new Date().getFullYear()} SpringsCircle</div>
      </footer>
    </>
  );
};

const RightSidebar = () => (
  <aside className="rs" aria-label="Side panel">
    <div className="rs-inner">
      <RightPanelContent />
    </div>
  </aside>
);

export default RightSidebar;
