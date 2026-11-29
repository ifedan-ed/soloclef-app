// An answer drawn on its own, for the browser tests (e2e/markdown.spec.js).
// Only in builds with EXPO_PUBLIC_DEV_SCREENS=1 (the browser tests' build);
// any other build sends the link to the start.
import { Redirect } from "expo-router";

import { MarkdownSample } from "@/features/dev/MarkdownSample";

export { ErrorBoundary } from "@/ui/ScreenError";

const DEV_SCREENS = process.env.EXPO_PUBLIC_DEV_SCREENS === "1";

export default function MarkdownSampleRoute() {
  return DEV_SCREENS ? <MarkdownSample /> : <Redirect href="/" />;
}
