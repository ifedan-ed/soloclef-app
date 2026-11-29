// A Studio output's page (plan §2.5): features/studio/OutputScreen.tsx.
import { useLocalSearchParams } from "expo-router";

import { OutputScreen } from "@/features/studio/OutputScreen";

export { ErrorBoundary } from "@/ui/ScreenError";

export default function NotebookOutputPage() {
  const { id, outputId } = useLocalSearchParams<{ id: string; outputId: string }>();
  return <OutputScreen notebookId={Number(id)} outputId={Number(outputId)} />;
}
