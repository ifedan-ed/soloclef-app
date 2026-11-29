// A flashcard's or quiz question's text: plain text with \( inline \) and
// \[ display \] TeX drawn as the chat draws maths (ui/markdown/MathView.tsx).
// Text whose delimiters don't pair up shows as it is.
import { Text as RNText, View, type StyleProp, type TextStyle } from "react-native";

import { parseStudyText } from "../../../lib/studio/studyText";
import { MathBlock, MathInline } from "../../../ui/markdown/MathView";
import { Text } from "../../../ui/Text";
import { type TypeVariant } from "../../../ui/theme/tokens";

export function StudyText({ content, variant = "body", style, testID }: { content: string; variant?: TypeVariant; style?: StyleProp<TextStyle>; testID?: string }) {
  const segments = parseStudyText(content);
  if (!segments) {
    return (
      <Text variant={variant} style={style} testID={testID}>
        {content}
      </Text>
    );
  }
  const hasDisplay = segments.some((s) => s.type === "math" && s.display);
  if (!hasDisplay) {
    return (
      <Text variant={variant} style={style} testID={testID} accessibilityLabel={content}>
        {segments.map((s) => (s.type === "text" ? <RNText key={s.offset}>{s.value}</RNText> : <MathInline key={s.offset} tex={s.value} />))}
      </Text>
    );
  }
  // Display maths stands on its own line between the runs of text.
  const runs: { key: number; inline: typeof segments; block?: string }[] = [];
  let current: typeof segments = [];
  for (const s of segments) {
    if (s.type === "math" && s.display) {
      if (current.length) runs.push({ key: current[0].offset, inline: current });
      current = [];
      runs.push({ key: s.offset, inline: [], block: s.value });
    } else current.push(s);
  }
  if (current.length) runs.push({ key: current[0].offset, inline: current });
  return (
    <View testID={testID} accessible accessibilityLabel={content} style={{ gap: 4 }}>
      {runs.map((run) =>
        run.block !== undefined ? (
          <MathBlock key={run.key} tex={run.block} live={false} />
        ) : (
          <Text key={run.key} variant={variant} style={style}>
            {run.inline.map((s) => (s.type === "text" ? <RNText key={s.offset}>{s.value}</RNText> : <MathInline key={s.offset} tex={s.value} />))}
          </Text>
        ),
      )}
    </View>
  );
}
