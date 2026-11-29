// A note: its Markdown with the toolbar and Preview (features/notes/editor).
import { useLocalSearchParams } from "expo-router";

import { NoteEditorScreen } from "@/features/notes/editor/NoteEditorScreen";

export { ErrorBoundary } from "@/ui/ScreenError";

export default function NoteRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <NoteEditorScreen id={id} />;
}
