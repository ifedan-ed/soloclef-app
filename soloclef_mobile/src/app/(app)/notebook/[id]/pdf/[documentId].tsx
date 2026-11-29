// A cited document's original, opened at the cited page with the passage
// marked (features/pdf/PdfScreen.tsx): the citation sheet's "Open p. N".
import { useLocalSearchParams } from "expo-router";

import { PdfScreen } from "@/features/pdf/PdfScreen";

export { ErrorBoundary } from "@/ui/ScreenError";

export default function NotebookPdfPage() {
  const { id, documentId, page, highlight, title } = useLocalSearchParams<{ id: string; documentId: string; page?: string; highlight?: string; title?: string }>();
  const p = page ? Number(page) : undefined;
  return <PdfScreen notebookId={Number(id)} documentId={Number(documentId)} page={p && Number.isInteger(p) ? p : undefined} highlight={highlight} title={title} />;
}
