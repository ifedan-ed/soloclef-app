import { useLocalSearchParams } from "expo-router";

import { SourceGuideScreen } from "@/features/sources/SourceGuideScreen";

export { ErrorBoundary } from "@/ui/ScreenError";

export default function NotebookSourcePage() {
  const { id, sourceId } = useLocalSearchParams<{ id: string; sourceId: string }>();
  return <SourceGuideScreen notebookId={Number(id)} sourceId={Number(sourceId)} />;
}
