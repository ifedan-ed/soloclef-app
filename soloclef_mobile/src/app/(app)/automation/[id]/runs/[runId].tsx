import { useLocalSearchParams } from "expo-router";

import { RunScreen } from "@/features/automations/RunScreen";

export { ErrorBoundary } from "@/ui/ScreenError";

export default function AutomationRunPage() {
  const { id, runId } = useLocalSearchParams<{ id: string; runId: string }>();
  return <RunScreen automationId={Number(id)} runId={Number(runId)} />;
}
