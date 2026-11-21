import { useEffect, useRef, useState } from "react";
import { PanelRight, X } from "lucide-react";
import { RightPanelContent } from "../RightSidebar";

// Tablets (640–1023px): the right panel slides in from a button.
const MediumSidebarToggle = () => {
  const [open, setOpen] = useState(false);
  const panelRef = useRef(null);
  const buttonRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e) => {
      if (panelRef.current?.contains(e.target) || buttonRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    const onKey = (e) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <>
      <div ref={panelRef} className={`rs-drawer ${open ? "open" : ""}`} aria-hidden={!open}>
        <RightPanelContent />
      </div>
      <button
        ref={buttonRef}
        type="button"
        className="rs-drawer-toggle"
        onClick={() => setOpen((o) => !o)}
        aria-label={open ? "Close side panel" : "Open side panel"}
        aria-expanded={open}
      >
        {open ? <X size={18} /> : <PanelRight size={18} />}
      </button>
    </>
  );
};

export default MediumSidebarToggle;
