// Everything behind sign-in: the tabs, and the pages opened from them. The
// change stream (lib/live/, docs/live.md) runs while someone is signed in.
// Push is wired here (lib/push/usePush.ts): this phone's registration, a toast
// in place of a banner while the app is in front, and taps opening their route.
// The upload queue resumes here (features/sources/uploads/fileLifecycle.ts).
// Changes
// held when the server ended this account's last session come back here
// (lib/outbox/held.ts), with a toast.
import { useQueryClient } from "@tanstack/react-query";
import { Stack } from "expo-router";
import { useEffect } from "react";

import { useSession } from "@/features/auth/session";
import { RefusedToasts } from "@/features/sync/RefusedToasts";
import { useMe } from "@/features/settings/account";
import { startLive, stopLive } from "@/lib/live/runtime";
import { heldWords, restoreHeld } from "@/lib/outbox/held";
import { usePresenceHeartbeat } from "@/lib/push/usePresence";
import { usePushLifecycle } from "@/lib/push/usePush";
import { useResumeUploads } from "@/features/sources/uploads/fileLifecycle";
import { useTheme } from "@/ui/theme/ThemeProvider";
import { useToast } from "@/ui/Toast";

export { ErrorBoundary } from "@/ui/ScreenError";

export const unstable_settings = { anchor: "(tabs)" };

export default function AppLayout() {
  const { colors } = useTheme();
  const accountId = useMe().data?.id;
  const queryClient = useQueryClient();
  useEffect(() => {
    if (accountId) startLive(accountId, queryClient);
  }, [accountId, queryClient]);
  useEffect(() => () => stopLive(), []);
  const toast = useToast();
  useEffect(() => {
    if (!accountId) return;
    void restoreHeld(accountId).then((back) => {
      if (back) toast(`${heldWords(back)} made offline ${back.changes + back.refused + back.drafts === 1 ? "is" : "are"} back.`);
    });
  }, [accountId, toast]);
  const { signedIn } = useSession();
  usePushLifecycle(signedIn);
  // No push while the app is in front (lib/push/presence.ts).
  usePresenceHeartbeat(signedIn);
  // Uploads left waiting by a restart go on once someone is signed in.
  useResumeUploads();
  return (
    <>
      <RefusedToasts />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg }, animation: "slide_from_right" }} />
    </>
  );
}
