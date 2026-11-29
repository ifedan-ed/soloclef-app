// Spike S4/S10's bench: a conversation streaming a long answer, for the
// measurements (the browser tests' e2e/bench.spec.js; on a phone,
// .maestro/render-bench.yaml). Only in builds with EXPO_PUBLIC_DEV_SCREENS=1
// (the browser tests' build, the EAS "bench" profile); any other build sends
// the link to the start.
import { Redirect, useLocalSearchParams } from "expo-router";

import { ChatBench } from "@/features/dev/ChatBench";

export { ErrorBoundary } from "@/ui/ScreenError";

const DEV_SCREENS = process.env.EXPO_PUBLIC_DEV_SCREENS === "1";

export default function ChatBenchRoute() {
  const params = useLocalSearchParams<{ list?: string; history?: string; chars?: string; autostart?: string }>();
  return DEV_SCREENS ? <ChatBench params={params} /> : <Redirect href="/" />;
}
