import React, { useState } from "react";
import { Link } from "react-router-dom";
import { MessageCircleQuestion, Info, Users, RefreshCw, ChevronRight } from "lucide-react";
import { APP_NAME } from "../../constants/appConfig";
import { useSupportChat } from "../../context/SupportChatContext";
import { Section } from "./shared";

export default function HelpAbout() {
  const { setSupportOpen } = useSupportChat() || {};
  const [checking, setChecking] = useState(false);
  const [updateMsg, setUpdateMsg] = useState("");

  const checkForUpdate = async () => {
    setChecking(true);
    setUpdateMsg("");
    try {
      const reg = await navigator.serviceWorker?.getRegistration();
      await reg?.update();
      if (reg?.waiting) {
        setUpdateMsg("Update found — reloading…");
        reg.waiting.postMessage({ type: "SKIP_WAITING" });
        setTimeout(() => window.location.reload(), 600);
      } else {
        setUpdateMsg("You’re on the latest version.");
      }
    } catch {
      setUpdateMsg("Couldn’t check right now.");
    } finally {
      setChecking(false);
    }
  };

  const links = [
    { icon: MessageCircleQuestion, label: "Chat with support", desc: "Ask a question or report a problem", onClick: () => setSupportOpen?.(true) },
    { icon: Users, label: "Community guidelines", desc: "How we keep this space safe", to: "/community" },
    { icon: Info, label: `About ${APP_NAME}`, desc: "Our story and mission", to: "/about" },
  ];

  return (
    <>
      <Section eyebrow="Help" title="We’re here for you">
        <div className="sc-card" style={{ padding: 6 }}>
          {links.map(({ icon: Icon, label, desc, to, onClick }) => {
            const inner = (
              <>
                <span className="st-device-icon"><Icon size={18} /></span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span className="sc-row-label" style={{ display: "block" }}>{label}</span>
                  <span className="sc-row-desc">{desc}</span>
                </span>
                <ChevronRight size={16} color="var(--sc-text-3)" />
              </>
            );
            return to ? (
              <Link key={label} to={to} className="st-link-row">{inner}</Link>
            ) : (
              <button key={label} type="button" onClick={onClick} className="st-link-row">{inner}</button>
            );
          })}
        </div>
      </Section>

      <Section eyebrow="About" title={APP_NAME}>
        <div className="sc-card">
          <p className="sc-row-desc" style={{ margin: "0 0 14px" }}>Connect, grow spiritually, and walk daily in faith — together.</p>
          <div className="st-actions">
            <button className="sc-btn sc-btn-ghost sc-btn-sm" onClick={checkForUpdate} disabled={checking}>
              <RefreshCw size={14} className={checking ? "st-spin" : ""} /> Check for updates
            </button>
            {updateMsg && <span className="sc-row-desc">{updateMsg}</span>}
          </div>
        </div>
      </Section>
    </>
  );
}
