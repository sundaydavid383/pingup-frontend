import React from "react";
import { PageHeader } from "../../component/Admin/ui";
import { PostModeration } from "./Posts";

export default function Flagged() {
  return (
    <>
      <PageHeader eyebrow="Moderation" title="Flagged posts" desc="Posts members reported. Keep them or remove them — either way the queue clears." />
      <PostModeration flaggedOnly />
    </>
  );
}
