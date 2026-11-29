import { useLocalSearchParams } from "expo-router";

import { InboxScreen } from "@/features/inbox/InboxScreen";

export { ErrorBoundary } from "@/ui/ScreenError";

/** `/inbox?tab=unread` (a push, a link) opens on that tab. */
export default function InboxTab() {
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  return <InboxScreen askedTab={tab} />;
}
