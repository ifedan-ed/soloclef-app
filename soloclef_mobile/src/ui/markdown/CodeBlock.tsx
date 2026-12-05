// A code block (plan §3.5): the web's look (a bar with the language in lower
// case and Copy, the code on --accent below it), coloured by Prism tokens
// (lib/render/highlight.ts, ui/markdown/codeTheme.ts) and scrolling
// sideways, never wrapped. Copy puts the code on the clipboard and says so;
// the code also takes the system's selection, as an answer's words do
// (ui/markdown/context.ts), for a line of it.
import * as Clipboard from "expo-clipboard";
import { useMemo } from "react";
import { ScrollView, View } from "react-native";

import { ReadingText } from "../ReadingText";
import { highlightCode, languageOf } from "../../lib/render/highlight";
import { IconButton } from "../IconButton";
import { useTheme } from "../theme/ThemeProvider";
import { MAX_FONT_SCALE } from "../theme/tokens";
import { useToast } from "../Toast";
import { codeColors, colorOf } from "./codeTheme";
import { useMarkdown } from "./context";
import { useMarkdownStyles } from "./styles";

export function CodeBlock({ code, language, live = false, quiet = false, note }: {
  code: string;
  /** The fence's info string, or a language name. */
  language: string;
  /** Still being written: coloured only while short (LIVE_HIGHLIGHT_MAX_CHARS). */
  live?: boolean;
  /** Maths waiting to be drawn: no bar, no colours. */
  quiet?: boolean;
  /** A line under the code (why it shows as code). */
  note?: string;
}) {
  const st = useMarkdownStyles();
  const { scheme } = useTheme();
  const toast = useToast();
  const { selectable } = useMarkdown();
  const theme = codeColors[scheme];
  const lang = languageOf(language);
  const lines = useMemo(() => highlightCode(code, quiet ? "" : lang, live), [code, lang, live, quiet]);
  const label = (language.trim().split(/\s+/)[0] || "code").toLowerCase();
  return (
    <View style={[st.code, { backgroundColor: theme.background }]} testID="code-block">
      {quiet ? null : (
        <View style={st.codeHead}>
          <ReadingText style={st.codeLang} maxFontSizeMultiplier={MAX_FONT_SCALE}>{label}</ReadingText>
          <IconButton
            icon="copy"
            size={16}
            label="Copy code"
            testID="code-copy"
            onPress={() => {
              Clipboard.setStringAsync(code).then(() => toast("Code copied"), () => toast("Couldn't copy the code", { error: true }));
            }}
          />
        </View>
      )}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[st.codeBody, quiet && { paddingTop: 12 }]}>
        {/* As wide as its longest line, which scrolls sideways (fit). */}
        <ReadingText style={[st.codeText, { color: theme.base }]} selectable={selectable} fit accessibilityLabel={`Code${label === "code" ? "" : `, ${label}`}: ${code}`} maxFontSizeMultiplier={MAX_FONT_SCALE}>
          {lines.map((line, i) => (
            <ReadingText key={i}>
              {line.map((run, j) => (
                <ReadingText key={j} style={run.types.length ? { color: colorOf(theme, run.types), fontWeight: run.types.some((t) => theme.bold.has(t)) ? "700" : undefined } : undefined}>
                  {run.text}
                </ReadingText>
              ))}
              {i < lines.length - 1 ? "\n" : null}
            </ReadingText>
          ))}
        </ReadingText>
      </ScrollView>
      {note ? <ReadingText style={st.codeNote}>{note}</ReadingText> : null}
    </View>
  );
}
