// Maths in an answer (plan §3.5). Inside a line: Unicode where the TeX is
// simple (lib/render/inlineMath.ts), else MathJax's SVG sitting on the
// line's baseline. On its own line: MathJax's SVG, centred, scrolling
// sideways when wider than the column (MathJax 3 does not break lines).
// VoiceOver and TalkBack read the TeX. A formula MathJax can't read shows
// as TeX in a code block.
//
// Formulas are converted a few at a time between frames (lib/render/
// slices.ts), not while the answer draws: until then the
// TeX shows, quietly. A formula still being written (its block open) is not
// converted until it is finished.
import { useEffect, useState } from "react";
import { Platform, ScrollView, View } from "react-native";
import { SvgXml } from "react-native-svg";

import { ReadingText } from "../ReadingText";
import { inlineMathToUnicode } from "../../lib/render/inlineMath";
import { peekMath, whenMathReady, type MathSvg } from "../../lib/render/math";
import { useTheme } from "../theme/ThemeProvider";
import { CodeBlock } from "./CodeBlock";
import { BODY_SIZE, useMarkdownStyles } from "./styles";

/**
 * The formula once converted: undefined while waiting, null if it can't be
 * drawn. What the conversion gives goes into state: the React Compiler keeps
 * a call's result while its arguments are the same, so reading the cache
 * again at the next render would not see the formula arrive.
 */
function useMath(tex: string, display: boolean, enabled: boolean): MathSvg | null | undefined {
  const key = `${display ? "D" : "I"}${tex}`;
  const [got, setGot] = useState<{ key: string; svg: MathSvg | null } | null>(null);
  const kept = enabled ? peekMath(tex, display) : undefined;
  const done = got?.key === key ? got.svg : kept;
  useEffect(() => {
    if (!enabled || done !== undefined) return;
    return whenMathReady(tex, display, () => setGot({ key: `${display ? "D" : "I"}${tex}`, svg: peekMath(tex, display) ?? null }));
  }, [tex, display, enabled, done]);
  return enabled ? done : undefined;
}

export function MathBlock({ tex, live }: { tex: string; live: boolean }) {
  const st = useMarkdownStyles();
  const { colors } = useTheme();
  const svg = useMath(tex, true, !live);
  if (svg === null) return <CodeBlock code={tex} language="tex" note="Shown as TeX: this formula couldn't be drawn." />;
  if (svg === undefined) return <CodeBlock code={tex} language="tex" live quiet />;
  const width = svg.width * BODY_SIZE;
  const height = svg.height * BODY_SIZE;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1, justifyContent: "center" }} testID="math-block">
      <View style={st.mathBlock} accessible accessibilityRole="image" accessibilityLabel={tex}>
        <SvgXml xml={svg.xml} width={width} height={height} color={colors.fg} />
      </View>
    </ScrollView>
  );
}

export function MathInline({ tex }: { tex: string }) {
  const st = useMarkdownStyles();
  const { colors } = useTheme();
  const unicode = inlineMathToUnicode(tex);
  const svg = useMath(tex, false, unicode === null);
  if (unicode !== null) return <ReadingText accessibilityLabel={tex}>{unicode}</ReadingText>;
  if (!svg) return <ReadingText style={st.inlineCode}>{svg === null ? `$$${tex}$$` : tex}</ReadingText>;
  const width = svg.width * BODY_SIZE;
  const height = svg.height * BODY_SIZE;
  const depth = svg.depth * BODY_SIZE;
  if (Platform.OS === "web") {
    // In the browser build an svg sits in the line like text, lowered by its depth.
    return (
      <ReadingText accessibilityLabel={tex} testID="math-inline">
        <SvgXml xml={svg.xml} width={width} height={height} color={colors.fg} style={{ verticalAlign: -depth } as object} />
      </ReadingText>
    );
  }
  // A view in a line sits on the baseline: lowered by the formula's depth.
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={tex} style={{ width, height, transform: [{ translateY: depth }] }} testID="math-inline">
      <SvgXml xml={svg.xml} width={width} height={height} color={colors.fg} />
    </View>
  );
}
