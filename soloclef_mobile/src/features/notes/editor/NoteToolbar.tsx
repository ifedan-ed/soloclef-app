// The Markdown toolbar, on the keyboard: bold, italic, strikethrough,
// heading (cycles # → ## → ### → none), bulleted, numbered and check lists,
// quote, inline code, code block and link, then Hide keyboard. Each tool
// edits the text around the selection (markdownEdits.ts) and keeps the cursor
// in the box. The tools scroll sideways on a narrow phone (each button is
// 44 pt: eleven of them are about 540 pt, an iPhone is 393 pt wide); Hide
// keyboard is pinned at the bar's right end, outside that scroll, so it is
// always in sight. It has to be: the note's body is the text box's own scroll,
// so a drag there scrolls the text and leaves the keyboard up (the iPhone
// simulator, 2026-10-10: with Hide keyboard last in the scroll, only Preview,
// Back or the … menu put the keyboard away).
import { Keyboard, ScrollView, View } from "react-native";

import { IconButton } from "../../../ui/IconButton";
import type { IconName } from "../../../ui/Icon";
import { makeStyles } from "../../../ui/theme/ThemeProvider";
import { space } from "../../../ui/theme/tokens";
import { codeBlock, cycleHeading, link, toggleInline, toggleLine, type Edit, type Selection } from "./markdownEdits";

type Tool = { id: string; icon: IconName; label: string; run: (text: string, sel: Selection) => Edit };

export const TOOLS: Tool[] = [
  { id: "bold", icon: "bold", label: "Bold", run: (t, s) => toggleInline(t, s, "bold") },
  { id: "italic", icon: "italic", label: "Italic", run: (t, s) => toggleInline(t, s, "italic") },
  { id: "strike", icon: "strike", label: "Strikethrough", run: (t, s) => toggleInline(t, s, "strike") },
  { id: "heading", icon: "heading", label: "Heading", run: cycleHeading },
  { id: "bullet", icon: "list", label: "Bulleted list", run: (t, s) => toggleLine(t, s, "bullet") },
  { id: "numbered", icon: "numbered", label: "Numbered list", run: (t, s) => toggleLine(t, s, "numbered") },
  { id: "checklist", icon: "checklist", label: "Checklist", run: (t, s) => toggleLine(t, s, "checklist") },
  { id: "quote", icon: "quote", label: "Quote", run: (t, s) => toggleLine(t, s, "quote") },
  { id: "code", icon: "code", label: "Inline code", run: (t, s) => toggleInline(t, s, "code") },
  { id: "codeblock", icon: "source", label: "Code block", run: codeBlock },
  { id: "link", icon: "link", label: "Link", run: link },
];

export function NoteToolbar({ text, selection, onEdit }: { text: string; selection: () => Selection; onEdit: (edit: Edit) => void }) {
  const st = useStyles();
  return (
    <View style={st.bar} accessibilityRole="toolbar" testID="note-toolbar">
      <ScrollView horizontal keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={false} style={st.tools} contentContainerStyle={st.row} testID="note-toolbar-tools">
        {TOOLS.map((tool) => (
          <IconButton key={tool.id} icon={tool.icon} label={tool.label} onPress={() => onEdit(tool.run(text, selection()))} testID={`tool-${tool.id}`} />
        ))}
      </ScrollView>
      <View style={st.pinned}>
        <IconButton icon="keyboardHide" label="Hide keyboard" onPress={() => Keyboard.dismiss()} testID="tool-hide-keyboard" />
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  bar: { flexDirection: "row", alignItems: "center", minHeight: 48 },
  tools: { flex: 1 },
  row: { paddingHorizontal: space[2], gap: space[1], alignItems: "center", minHeight: 48 },
  // A rule between the scrolling tools and the pinned button: the tools pass under the rule, never under the button.
  pinned: { paddingHorizontal: space[1], borderLeftWidth: 1, borderLeftColor: c.border, minHeight: 48, justifyContent: "center" },
}));
