import { useLocalSearchParams } from "expo-router";

import { ResearchScreen } from "@/features/sources/research/ResearchScreen";

export { ErrorBoundary } from "@/ui/ScreenError";

export default function NotebookResearchPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <ResearchScreen notebookId={Number(id)} />;
}
