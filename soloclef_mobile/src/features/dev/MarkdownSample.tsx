// An answer drawn on its own (only in builds with EXPO_PUBLIC_DEV_SCREENS=1):
// - the browser tests' looks and screenshots: the test passes the answer in
//   `globalThis.__soloclefMarkdown`;
// - the phone walkthrough of text selection (.maestro/text-selection,
//   .eas/workflows/e2e-text-selection.yml), which needs no account: with no
//   answer passed, PHONE_SAMPLE, then the 50 KB test answer under it for a
//   long scroll.
// A citation's tap and a link's tap are shown in a line above the answer,
// and a box to paste into lets the walkthrough read what Copy put on the
// phone's clipboard (.maestro/text-selection/inline-maths.yaml).
import { useMemo, useState } from "react";
import { ScrollView, TextInput } from "react-native";

import { citationChip, type CitationToken } from "../../lib/render/citations";
import { Markdown } from "../../ui/markdown/Markdown";
import { Screen } from "../../ui/Screen";
import { Text } from "../../ui/Text";
import { useTheme } from "../../ui/theme/ThemeProvider";
import { gutter } from "../../ui/theme/tokens";

type G = typeof globalThis & { __soloclefMarkdown?: { text: string } };

/**
 * What the walkthrough holds and taps: a heading, a paragraph of plain words
 * (a hold selects one of them), a paragraph that is only a link, long
 * enough to fill its lines (Maestro finds a text view by its whole text and
 * taps its middle; on Android a tap past a line's end is the block's, not
 * the link's), a
 * citation chip in a line, and the same chip alone in a paragraph (on the
 * iPhone a chip is a run of the text, found the same way).
 */
const PHONE_SAMPLE = [
  "# Selection check",
  "Hold a word in this sentence to select only that word, then drag the handles.",
  "[Open the guideline on the example organisation's website, which this whole sentence links to](https://www.example.org/guideline)",
  "Oxygen below 90% needs a review [citation:4821].",
  "[citation:4821]",
  // A formula drawn in the line (MathJax's, not simple enough for Unicode).
  // Long enough to reach past the line's middle, where a hold lands.
  "So $$\\binom{n}{k}+\\binom{n}{k+1}=\\binom{n+1}{k+1}=\\frac{(n+1)!}{(k+1)!\\,(n-k)!}$$",
].join("\n\n");

export function MarkdownSample() {
  const given = (globalThis as G).__soloclefMarkdown;
  const [tapped, setTapped] = useState<CitationToken | null>(null);
  const [opened, setOpened] = useState<string | null>(null);
  const [pasted, setPasted] = useState("");
  const { colors } = useTheme();
  // The phone's sample, with the 50 KB answer for length (made once: about 50 KB of generated text).
  const text = useMemo(() => {
    if (given) return given.text;
    // A CommonJS file shared with the bench scripts, as ChatBench.tsx reads it.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { makeAnswers } = require("./benchAnswers") as { makeAnswers: () => Record<string, string> };
    return `${PHONE_SAMPLE}\n\n${makeAnswers()["mixed-50k.md"]}`;
  }, [given]);
  return (
    <Screen edges={["top", "left", "right", "bottom"]} testID="markdown-sample">
      <ScrollView contentContainerStyle={{ padding: gutter, paddingBottom: 48 }} testID="markdown-scroll">
        {tapped ? <Text tone="muted" testID="tapped">{`Tapped: ${citationChip(tapped).spoken}`}</Text> : null}
        {opened ? <Text tone="muted" testID="opened">{`Opened: ${opened}`}</Text> : null}
        <TextInput value={pasted} onChangeText={setPasted} placeholder="Paste here" placeholderTextColor={colors.mutedFg}
          multiline accessibilityLabel="Paste here" testID="paste"
          style={{ minHeight: 56, borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: 8, fontSize: 16, marginBottom: 12, color: colors.fg }} />
        <Markdown text={text} onCitation={setTapped} onLink={setOpened} testID="markdown" />
      </ScrollView>
    </Screen>
  );
}
