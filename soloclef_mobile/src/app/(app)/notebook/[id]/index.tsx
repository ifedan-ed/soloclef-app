import { useLocalSearchParams } from "expo-router";
import { useMemo } from "react";

import { NotebookScreen } from "@/features/notebooks/notebook/NotebookScreen";
import { readNotebookFocus } from "@/features/notebooks/search/contentSearch";

export { ErrorBoundary } from "@/ui/ScreenError";

export default function NotebookPage() {
  const { id, pane, source, note } = useLocalSearchParams<{ id: string; pane?: string; source?: string; note?: string }>();
  // A link from Search names a source (?source=) or a note (?note=) to open over the notebook (the web's content-search.ts).
  const focus = useMemo(() => readNotebookFocus({ source, note }), [source, note]);
  return <NotebookScreen notebookId={Number(id)} askedPane={pane} focus={focus} />;
}
