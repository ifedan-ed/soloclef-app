// One docs page, by its slug (help/docs.json).
import { useLocalSearchParams } from "expo-router";

import { HelpPageScreen } from "@/features/help/HelpScreens";

export { ErrorBoundary } from "@/ui/ScreenError";

export default function HelpPage() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  return <HelpPageScreen slug={String(slug ?? "")} />;
}
