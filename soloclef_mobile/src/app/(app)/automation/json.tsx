// Edit as JSON: the builder opened on its JSON mode (the same screen; a link
// to /automation/json lands here, with the same ?id=).
import { useLocalSearchParams } from "expo-router";

import { BuilderScreen } from "@/features/automations/builder/BuilderScreen";

export { ErrorBoundary } from "@/ui/ScreenError";

export default function AutomationJsonPage() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  return <BuilderScreen automationId={id ? Number(id) : undefined} mode="json" />;
}
