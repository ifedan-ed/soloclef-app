// A Markdown text box with the toolbar on the keyboard (plan decision 8):
// the note editor's and the memory pages' writing surface. The toolbar's
// buttons edit the text around the selection (markdownEdits.ts) and keep the
// caret in the box; Return at the end of a list item continues the list.
// The text itself is the caller's state: nothing is saved here.
//
// On the iPhone the box gets its text only once it has its frame (`placed`):
// React Native's iOS text view (RCTTextInputComponentView, 0.86) is handed
// its first text while its frame is still zero and scrolls the first line
// into that empty frame, so a note opened with its first line half under the
// title box, the text scrolled up in the box (the iPhone simulator,
// 2026-10-10). Until then the box is empty, without its placeholder, and does
// not take typing (a key pressed then would replace the note with that key);
// the note's text shows in its place meanwhile, as plain text where the box
// will draw it. The empty box alone was a blank page between Preview and the
// text, for up to a second on the simulator (run 01a12785, 2026-10-10:
// "flickers and shows nothing"). Android and the browser build take the text
// at once.
import { useRef, useState, type ReactNode, type RefObject } from "react";
import { Platform, Text, TextInput, View, type NativeSyntheticEvent, type TextInputSelectionChangeEventData } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { makeStyles, useTheme } from "../../../ui/theme/ThemeProvider";
import { gutter, MAX_FONT_SCALE, space } from "../../../ui/theme/tokens";
import { continueList, type Edit, type Selection } from "./markdownEdits";
import { NoteToolbar } from "./NoteToolbar";

export function MarkdownField({ value, onChange, placeholder, maxLength, accessibilityLabel, inputRef, testID }: {
  value: string;
  onChange: (text: string) => void;
  placeholder: string;
  maxLength?: number;
  accessibilityLabel: string;
  /** The box, for a caller that focuses it (the title's Return). */
  inputRef?: RefObject<TextInput | null>;
  testID: string;
}) {
  const st = useStyles();
  const { colors } = useTheme();
  const own = useRef<TextInput>(null);
  const input = inputRef ?? own;
  const selection = useRef<Selection>({ start: 0, end: 0 });
  const [forced, setForced] = useState<Selection | undefined>(undefined);
  const [placed, setPlaced] = useState(!HOLD_TEXT_UNTIL_LAID_OUT);

  const apply = (edit: Edit) => {
    onChange(edit.text);
    selection.current = edit.selection;
    setForced(edit.selection);
    input.current?.focus();
  };

  const onChangeText = (next: string) => {
    const at = selection.current;
    const listed = at.start === at.end ? continueList(value, next, at.start) : null;
    if (listed) apply(listed);
    else onChange(next);
  };

  const onSelectionChange = (e: NativeSyntheticEvent<TextInputSelectionChangeEventData>) => {
    selection.current = e.nativeEvent.selection;
    if (forced) setForced(undefined);
  };

  return (
    <>
      <View style={st.fill}>
        <TextInput
          ref={input}
          value={placed ? value : ""}
          editable={placed}
          onLayout={placed ? undefined : () => setPlaced(true)}
          onChangeText={onChangeText}
          onSelectionChange={onSelectionChange}
          selection={forced}
          multiline
          textAlignVertical="top"
          autoCapitalize="sentences"
          autoCorrect
          scrollEnabled
          maxLength={maxLength}
          placeholder={placed ? placeholder : undefined}
          placeholderTextColor={colors.mutedFg}
          style={[st.body, { color: colors.fg }]}
          maxFontSizeMultiplier={MAX_FONT_SCALE}
          accessibilityLabel={accessibilityLabel}
          testID={testID}
        />
        {placed ? null : (
          // The text where the box will draw it, until the box has it (see the top).
          <Text style={[st.body, st.holding, { color: colors.fg }]} maxFontSizeMultiplier={MAX_FONT_SCALE} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" testID={`${testID}-holding`}>
            {value}
          </Text>
        )}
      </View>
      <ToolbarDock>
        <NoteToolbar text={value} selection={() => selection.current} onEdit={apply} />
      </ToolbarDock>
    </>
  );
}

/** iOS only: the text goes in once the box has its frame (see the top). docs/limits.md, "Notes". */
export const HOLD_TEXT_UNTIL_LAID_OUT = Platform.OS === "ios";

/** The toolbar's bar: above the home indicator, and on the keyboard while it
 * is up. Its padding for the home indicator goes behind the keyboard: the
 * page's KeyboardRoom is offset by the same inset, negative (NoteEditorScreen,
 * MemoryScreen; ui/KeyboardRoom.tsx). */
export function ToolbarDock({ children }: { children: ReactNode }) {
  const st = useStyles();
  const { bottom } = useSafeAreaInsets();
  return <View style={[st.dock, { paddingBottom: bottom }]}>{children}</View>;
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1 },
  holding: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, overflow: "hidden", pointerEvents: "none" },
  body: {
    flex: 1,
    // No focus ring in the browser build (as the Composer); a phone's text view has none.
    outlineWidth: 0,
    outlineStyle: "solid",
    paddingHorizontal: gutter,
    paddingTop: space[2],
    paddingBottom: space[4],
    fontSize: 16,
    lineHeight: 24,
  },
  dock: { borderTopWidth: 1, borderTopColor: c.border, backgroundColor: c.bg },
}));
