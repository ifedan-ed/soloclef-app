import { useLocalSearchParams } from "expo-router";

import { DocumentScreen } from "@/features/sources/document/DocumentScreen";

export { ErrorBoundary } from "@/ui/ScreenError";

export default function NotebookDocumentPage() {
  const { id, documentId, title } = useLocalSearchParams<{ id: string; documentId: string; title?: string }>();
  return <DocumentScreen notebookId={Number(id)} documentId={Number(documentId)} title={title} />;
}
