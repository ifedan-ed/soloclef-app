// Select text: a message as plain text in one native text view, for choosing
// part of it with the phone's own handles. An answer drawn as Markdown is
// many separate Text blocks, and a selection cannot cross from one to the
// next; on the iPhone a selectable Text only offers Copy of the whole block,
// with no handles at all. Here the whole message is one text
// (features/chat/answerCopy.ts: the Markdown flattened as Copy makes it,
// citations as [n], the Sources at the end), so the handles drag across
// paragraphs, the view scrolls under them, and the system menu's Copy and
// Share do the rest.
//
// The view per platform, each the one that gives real handles:
// - iPhone and the browser build: a read-only multiline TextInput (a
//   UITextView that is not editable but still selectable; a readonly
//   textarea), scrolling itself.
// - Android: one selectable Text in a ScrollView. A TextInput there is not
//   the answer: `editable={false}` disables the view (ReactTextInputManager,
//   setEditable), and a disabled EditText cannot be selected at all.
import { ActivityIndicator, Platform, ScrollView, Text, TextInput, View } from "react-native";

import { parseMentionSegments } from "../../lib/chat/mentions";
import type { ChatMessage } from "../../lib/chat/parts";
import type { SheetContentProps } from "../../ui/sheets/SheetHost";
import { SheetHeader } from "../../ui/sheets/Sheet";
import { makeStyles, useTheme } from "../../ui/theme/ThemeProvider";
import { MAX_FONT_SCALE, space, type } from "../../ui/theme/tokens";
import { useAccountScope } from "../settings/account";
import { useAnswerPlain } from "./answerCopy";

export type SelectTextProps =
  /** An answer: its text parts, flattened here once its sources are named. */
  | { answer: readonly string[] }
  /** A question: its words as sent, a mention as "@title" (as its chip reads). */
  | { question: string };

/** A question's text as it reads in its bubble: each mention as "@title". */
export function questionPlain(text: string, mentions: ChatMessage["mentionInfos"]): string {
  return parseMentionSegments(text, mentions ?? [])
    .map((seg) => (seg.type === "text" ? seg.value : `@${seg.doc.title}`))
    .join("");
}

const NO_PARTS: readonly string[] = [];

export function SelectTextSheet({ props, close }: SheetContentProps<SelectTextProps>) {
  const st = useStyles();
  const { colors } = useTheme();
  const { accountId } = useAccountScope();
  const answer = "answer" in props ? props.answer : NO_PARTS;
  const flattened = useAnswerPlain(accountId, answer);
  const text = "question" in props ? props.question : flattened;
  return (
    <View style={st.root}>
      <SheetHeader title="Select text" onClose={() => close()} testID="select-text" />
      {text === null ? (
        <ActivityIndicator style={st.wait} color={colors.mutedFg} accessibilityLabel="Loading" testID="select-text-loading" />
      ) : Platform.OS === "android" ? (
        <ScrollView style={st.root} contentContainerStyle={st.pad}>
          <Text selectable style={[st.text, { color: colors.fg }]} selectionColor={colors.brandText} maxFontSizeMultiplier={MAX_FONT_SCALE} testID="select-text-body">
            {text}
          </Text>
        </ScrollView>
      ) : (
        <TextInput
          value={text}
          editable={false}
          multiline
          scrollEnabled
          // Nothing to type: no keyboard, no autocorrect marks, the box drawn as page text.
          autoCorrect={false}
          spellCheck={false}
          textAlignVertical="top"
          maxFontSizeMultiplier={MAX_FONT_SCALE}
          accessibilityLabel="Message text"
          style={[st.root, st.pad, st.text, { color: colors.fg }]}
          testID="select-text-body"
        />
      )}
    </View>
  );
}

const useStyles = makeStyles(() => ({
  root: { flex: 1, minHeight: 0 },
  pad: { paddingHorizontal: space[4], paddingTop: space[3], paddingBottom: space[4] },
  text: { ...type.body },
  wait: { marginTop: space[6] },
}));
