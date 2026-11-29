// A public link to a Studio output, signed in or not (features/public/PublicOutputScreen.tsx).
import { useLocalSearchParams } from "expo-router";

import { PublicOutputScreen } from "@/features/public/PublicOutputScreen";

export { ErrorBoundary } from "@/ui/ScreenError";

export default function PublicOutputRoute() {
  const { token } = useLocalSearchParams<{ token: string }>();
  return <PublicOutputScreen token={String(token ?? "")} />;
}
