import React, { useState } from "react";
import { PageHeader } from "../../component/Admin/ui";
import { Composer, History } from "./Announcements";

export default function Notifications() {
  const [k, setK] = useState(0);
  return (
    <>
      <PageHeader eyebrow="Outreach" title="Direct notice" desc="Send one member a message from the SpringsCircle team." />
      <div className="ad-grid ad-grid-2">
        <Composer direct onSent={() => setK((x) => x + 1)} />
        <History directOnly refreshKey={k} />
      </div>
    </>
  );
}
