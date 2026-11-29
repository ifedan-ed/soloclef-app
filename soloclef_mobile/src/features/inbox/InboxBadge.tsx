// The Inbox tab's unread number, drawn apart from the tab bar (src/app/(app)/
// (tabs)/_layout.tsx) inside a Degrade: it reads the server's unread counts
// (checked against openapi.json at the boundary: lib/api/answers.ts) and
// hands the layout the number, or null for no badge. An error reading them
// (offline, or an answer the app can't read, which the API layer has already
// reported) is no badge; a throw while working it out is no badge too, and
// is reported by the Degrade around it. The tab bar itself never depends on
// either.
import { useEffect } from "react";

import { useInboxBadge } from "./inboxQueries";

export function InboxBadge({ onCount }: { onCount: (count: number | null) => void }) {
  const count = useInboxBadge();
  useEffect(() => {
    onCount(count);
  }, [count, onCount]);
  return null;
}
