// The builder: new (no params) or editing (?id=); ?mode=json opens on Edit as JSON.
import { useLocalSearchParams } from "expo-router";

import { BuilderScreen } from "@/features/automations/builder/BuilderScreen";

export { ErrorBoundary } from "@/ui/ScreenError";

export default function AutomationBuilderPage() {
  const { id, mode } = useLocalSearchParams<{ id?: string; mode?: string }>();
  return <BuilderScreen automationId={id ? Number(id) : undefined} mode={mode} />;
}
