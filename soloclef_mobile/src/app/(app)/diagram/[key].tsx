// A diagram full screen: Mermaid draws it again at the screen's size
// (ui/markdown/MermaidFrame.tsx), on a page that can be pinched to zoom, up
// to MAX_ZOOM, and moved. The source is the one its block opened this route
// for (lib/render/mermaid/mermaid.ts, openDiagram): the route itself names
// the diagram by its hash only, never by its text. If it has gone (a
// restart, sign-out), the screen says so.
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";

import { diagramKind, type Drawn, openedDiagram } from "@/lib/render/mermaid/mermaid";
import { Header } from "@/ui/Header";
import { CodeBlock } from "@/ui/markdown/CodeBlock";
import { MermaidFrame } from "@/ui/markdown/MermaidFrame";
import { Screen } from "@/ui/Screen";
import { Text } from "@/ui/Text";
import { makeStyles, useTheme } from "@/ui/theme/ThemeProvider";
import { gutter } from "@/ui/theme/tokens";

export { ErrorBoundary } from "@/ui/ScreenError";

/** How far a diagram zooms in: 6 times. docs/limits.md, "Notes". */
export const MAX_ZOOM = 6;

export default function DiagramScreen() {
  const { key, theme } = useLocalSearchParams<{ key: string; theme: string }>();
  const { colors } = useTheme();
  const st = useStyles();
  // Read once, as the screen opens: the block put the source there before it pushed this route.
  const [source] = useState(() => openedDiagram(key ?? ""));
  const [drawn, setDrawn] = useState<Drawn | null>(null);
  const [failed, setFailed] = useState(false);
  const dark = theme === "dark";
  const kind = drawn ? diagramKind(drawn.kind) : "Diagram";
  return (
    <Screen edges={["top", "left", "right", "bottom"]} testID="screen-diagram">
      <Header title={kind} subtitle={drawn ? "Pinch to zoom" : undefined} testID="diagram-header" />
      {source && failed ? (
        <View style={st.gone}>
          <CodeBlock code={source} language="mermaid" />
        </View>
      ) : source ? (
        <View style={[st.stage, { backgroundColor: dark ? colors.bg : "#ffffff" }]} accessible accessibilityRole="image" accessibilityLabel={kind} testID="diagram-stage">
          <MermaidFrame source={source} theme={dark ? "dark" : "light"} maxZoom={MAX_ZOOM} onDrawn={setDrawn} onFailed={() => setFailed(true)} />
        </View>
      ) : (
        <View style={st.gone}>
          <Text tone="muted">This diagram is no longer open. Go back to the note to see it again.</Text>
        </View>
      )}
    </Screen>
  );
}

const useStyles = makeStyles(() => ({
  stage: { flex: 1, margin: gutter, overflow: "hidden" },
  gone: { padding: gutter },
}));
