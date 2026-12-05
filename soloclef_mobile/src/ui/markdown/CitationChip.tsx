// A citation inside the answer's text (plan §3.5): a pressable chip sitting
// in the line, showing its number in the answer (1, 2, 3… as first cited:
// lib/render/citations.ts, numberCitations, through the Markdown's context)
// and spoken as "Source 2, opens the passage"; the tap hands back the token
// itself, so it opens the very passage cited. On a phone
// it is a real chip, a view inside the text; in the browser build a styled
// run of text, since a view inside text breaks the line there (as in PedsHub
// Tools' CitePill); in a selectable block on a phone a run of the native
// text view (citationRun: its number with its own tap, a link to VoiceOver
// and TalkBack). A docs chunk or anonymous upload is a quiet chip that
// does nothing, as on the web. An email's or a connected app's chip (an
// addressless source) has nothing to open, wherever it is drawn, so its tap
// is the chip's own: the cited-source sheet with its label, as the web's
// chip shows it on a tap (components/assistant-ui/source-citation.tsx).
import { Platform, Pressable, Text } from "react-native";

import type { CitedSourceProps } from "../../features/sheets/CitedSourceSheet";
import { citationChip, citationKey, type CitationToken } from "../../lib/render/citations";
import { Icon } from "../Icon";
import { ReadingText } from "../ReadingText";
// The queue, not features/sheets' catalog (whose typed openSheet would pull
// every sheet's screen into anything that draws Markdown), as TableBlock does.
import { sheets } from "../sheets/sheetQueue";
import { useTheme } from "../theme/ThemeProvider";
import { useMarkdown, type MarkdownShared } from "./context";
import { useMarkdownStyles, type MarkdownStyles } from "./styles";

/** What a chip shows and what its tap does: a source's sheet, the caller's citation tap, or nothing. */
function chipOf(token: CitationToken, shared: Pick<MarkdownShared, "onCitation" | "numbers">) {
  const number = shared.numbers.get(citationKey(token));
  const chip = citationChip(token, number);
  const press =
    token.kind === "source"
      ? () => sheets.open("cited-source", { token, number } satisfies CitedSourceProps)
      : chip.pressable && shared.onCitation
        ? () => shared.onCitation?.(token)
        : undefined;
  return { chip, press };
}

/**
 * A citation in a selectable block on a phone: a run of the native text
 * view, its number padded with unbreakable spaces (so the fill keeps it),
 * with its own tap. A plain call, not a component, so the block reads it as
 * one of its runs (ui/ReadingText.tsx, runsOf).
 */
export function citationRun(token: CitationToken, st: MarkdownStyles, shared: MarkdownShared, key: string) {
  const { chip, press } = chipOf(token, shared);
  return (
    <ReadingText key={key} style={st.chipRun} onPress={press} accessibilityLabel={chip.spoken} testID="citation">
      {`\u00a0${chip.text}\u00a0`}
    </ReadingText>
  );
}

export function CitationChip({ token }: { token: CitationToken }) {
  const st = useMarkdownStyles();
  const { colors } = useTheme();
  const shared = useMarkdown();
  const { chip, press } = chipOf(token, shared);
  if (Platform.OS === "web") {
    // A run of the line's own text, padded with thin spaces.
    return (
      <ReadingText
        style={st.chipWeb}
        onPress={press}
        accessibilityRole={token.kind === "source" ? "button" : press ? "link" : "text"}
        accessibilityLabel={chip.spoken}
        maxFontSizeMultiplier={1.3}
        testID="citation"
      >
        {`\u2009${chip.text}\u2009`}
      </ReadingText>
    );
  }
  return (
    <Pressable
      onPress={press}
      disabled={!press}
      hitSlop={{ top: 12, bottom: 12, left: 6, right: 6 }}
      accessibilityRole={token.kind === "source" ? "button" : press ? "link" : "text"}
      accessibilityLabel={chip.spoken}
      style={({ pressed }) => [st.chip, pressed && st.chipPressed]}
      testID="citation"
    >
      {chip.icon ? <Icon name={chip.icon === "file" ? "document" : chip.icon} size={11} color={colors.mutedFg} /> : null}
      <Text style={st.chipText} maxFontSizeMultiplier={1.3}>
        {chip.text}
      </Text>
    </Pressable>
  );
}
