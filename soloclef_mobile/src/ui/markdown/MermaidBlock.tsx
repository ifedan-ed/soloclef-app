// A ```mermaid block, in an answer or a note: drawn on the phone by Mermaid
// itself, as the website draws it (lib/render/mermaid/mermaid.ts,
// MermaidFrame.tsx), fitted to the width at its own proportions, never
// larger than Mermaid drew it, with Show source and Full screen (pinch to
// zoom, the diagram route). While the answer is still writing it, its code
// with a word; while it draws, a quiet box; when Mermaid can't read it, its
// code, as the website falls back to the code block. Nothing goes to the
// server, so it draws offline too. A screen reader hears what kind of diagram
// it is. One block serves the chat and the notes: `testID` is "diagram"
// unless the caller names it.
import { router } from "expo-router";
import { useState } from "react";
import { Pressable, useWindowDimensions, View } from "react-native";

import { diagramKind, type Drawn, type MermaidTheme, openDiagram } from "../../lib/render/mermaid/mermaid";
import { Button } from "../Button";
import { Text } from "../Text";
import { makeStyles, useTheme } from "../theme/ThemeProvider";
import { gutter, radius, space } from "../theme/tokens";
import { CodeBlock } from "./CodeBlock";
import { MermaidFrame } from "./MermaidFrame";

// The frame's padding and border, both sides: what the drawing has is the rest.
const FRAME_INSET = 2 * space[2] + 2;
// The box a diagram takes while Mermaid draws it.
const WAITING_HEIGHT = 120;

/** The diagram's size for the room: the full width at its proportions, never larger than Mermaid drew it (the website's max-width: 100%). */
export function fitDiagram(svgWidth: number, svgHeight: number, room: number): { width: number; height: number } {
  if (!(room > 0) || !(svgWidth > 0) || !(svgHeight > 0)) return { width: 0, height: 0 };
  const width = Math.min(room, svgWidth);
  return { width, height: (svgHeight * width) / svgWidth };
}

type Drawing = { for: string } & ({ drawn: Drawn } | { failed: "source" | "interrupted" });

export function MermaidBlock({ source, live = false, testID = "diagram" }: {
  source: string;
  /** Its block is still being written: nothing is drawn until it is whole. */
  live?: boolean;
  testID?: string;
}) {
  const st = useStyles();
  const { colors, scheme } = useTheme();
  const theme: MermaidTheme = scheme === "dark" ? "dark" : "light";
  const [drawing, setDrawing] = useState<Drawing | null>(null);
  const [room, setRoom] = useState(0);
  const { width: windowWidth } = useWindowDimensions();
  const [showSource, setShowSource] = useState<string | null>(null);
  // What is drawn belongs to one source in one theme: an edited note or a theme change draws again.
  const id = `${theme}\n${source}`;
  const mine = drawing && drawing.for === id ? drawing : null;
  const drawn = mine && "drawn" in mine ? mine.drawn : null;
  const failed = mine && "failed" in mine ? mine.failed : null;
  const onDrawn = (d: Drawn) => setDrawing({ for: id, drawn: d });
  const onFailed = () => setDrawing({ for: id, failed: "source" });
  const onInterrupted = () => setDrawing({ for: id, failed: "interrupted" });
  const redraw = () => {
    setShowSource(null);
    setDrawing(null);
  };

  if (live) return <CodeBlock code={source} language="mermaid" live note="The diagram appears when the answer is finished." />;

  if (failed || showSource === id) {
    return (
      <View style={st.wrap} testID={testID}>
        <View testID={`${testID}-code`}>
          <CodeBlock code={source} language="mermaid" />
        </View>
        <View style={st.row}>
          {failed ? (
            <Text variant="caption" tone="muted" style={st.flex} testID={`${testID}-why`} accessibilityLiveRegion="polite">
              {failed === "interrupted" ? "The diagram display stopped." : "This diagram couldn't be drawn."}
            </Text>
          ) : (
            <Button small kind="ghost" icon="preview" label="Show diagram" onPress={redraw} testID={`${testID}-show-diagram`} />
          )}
          {failed === "interrupted" ? (
            <Button small kind="ghost" icon="preview" label="Try again" onPress={redraw} testID={`${testID}-retry`} />
          ) : null}
        </View>
      </View>
    );
  }

  // Until the frame has been measured (and in the browser build, where its
  // onLayout did not arrive in the tests), the room a top-level block has.
  const fit = drawn ? fitDiagram(drawn.width, drawn.height, room > 0 ? room : windowWidth - 2 * gutter - FRAME_INSET) : null;
  const kind = drawn ? diagramKind(drawn.kind) : "Diagram";
  const open = () => router.push({ pathname: "/diagram/[key]", params: { key: openDiagram(source), theme } });
  return (
    <View style={st.wrap} testID={testID}>
      <View onLayout={(e) => setRoom(e.nativeEvent.layout.width - FRAME_INSET)} style={[st.frame, { backgroundColor: theme === "dark" ? colors.panel : "#ffffff" }]}>
        <Pressable
          onPress={drawn ? open : undefined}
          disabled={!drawn}
          accessibilityRole="image"
          accessibilityLabel={drawn ? `Diagram: ${kind}` : "Drawing the diagram"}
          accessibilityHint={drawn ? "Opens it full screen, to zoom" : undefined}
          style={st.center}
          testID={`${testID}-${drawn ? "svg" : "waiting"}`}
        >
          {/* The frame is there from the start: the WebView must be laid out to draw. */}
          <View style={fit ? { width: fit.width, height: fit.height } : st.waiting}>
            <MermaidFrame source={source} theme={theme} onDrawn={onDrawn} onFailed={onFailed} onInterrupted={onInterrupted} />
          </View>
        </Pressable>
      </View>
      <View style={st.row}>
        <Text variant="caption" tone="muted" style={st.flex} numberOfLines={1}>
          {drawn ? kind : "Drawing diagram…"}
        </Text>
        <Button small kind="ghost" icon="source" label="Show source" onPress={() => setShowSource(id)} testID={`${testID}-show-source`} />
        {drawn ? (
          <Button small kind="ghost" icon="fullScreen" label="Full screen" onPress={open} testID={`${testID}-full`} />
        ) : null}
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  wrap: { gap: space[1] },
  frame: { borderRadius: radius.sm, borderWidth: 1, borderColor: c.border, padding: space[2], overflow: "hidden" },
  center: { alignItems: "center" },
  waiting: { height: WAITING_HEIGHT, alignSelf: "stretch", borderRadius: radius.sm, backgroundColor: c.muted },
  row: { flexDirection: "row", alignItems: "center", gap: space[1] },
  flex: { flex: 1 },
}));
