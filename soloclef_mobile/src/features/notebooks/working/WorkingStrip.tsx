// The strip under a notebook's header, on every pane: what is going on in
// this notebook ("Answer being written · 0:42 · Stop", "Audio Overview ·
// Rendering · 40%"), and how many other things are. Tapping it shows the
// pane the work is on (the chat for an answer, Studio for an output, Sources
// for an upload or research). Read out politely, once per change, never
// tick by tick.
import { Pressable, View } from "react-native";

import { formatElapsed, useSecondClock } from "../../../lib/clock/secondClock";
import { feel } from "../../../ui/haptics";
import { Icon } from "../../../ui/Icon";
import { Text } from "../../../ui/Text";
import { makeStyles, useTheme } from "../../../ui/theme/ThemeProvider";
import { space } from "../../../ui/theme/tokens";
import { headline, useWork, type WorkItem, type WorkKind } from "./workingStore";

/** Where each kind of work shows: the pane a tap on the strip opens. */
export const PANE_FOR_WORK: Record<WorkKind, "sources" | "chat" | "studio"> = { answer: "chat", research: "sources", upload: "sources", output: "studio" };

export function WorkingStrip({ notebookId, onShow }: { notebookId: number; onShow?: (pane: "sources" | "chat" | "studio") => void }) {
  const items = useWork(notebookId);
  const top = headline(items);
  if (!top) return null;
  return <Strip top={top} more={items.length - 1} onShow={onShow} />;
}

function Strip({ top, more, onShow }: { top: WorkItem; more: number; onShow?: (pane: "sources" | "chat" | "studio") => void }) {
  const st = useStyles();
  const { colors } = useTheme();
  const words = [top.label, top.status].filter(Boolean).join(" · ");
  const since = top.kind === "answer" ? top.startedAt : undefined;
  const spoken = [top.label, top.status].filter(Boolean).join(", ");
  return (
    <View style={st.strip} testID="working-strip">
      <View style={[st.dot, { backgroundColor: colors.brand }]} />
      <Pressable
        testID="working-strip-show"
        style={st.text}
        accessible
        accessibilityRole={onShow ? "button" : undefined}
        accessibilityLiveRegion="polite"
        accessibilityLabel={spoken}
        accessibilityHint={onShow ? `Shows ${PANE_FOR_WORK[top.kind] === "chat" ? "the chat" : PANE_FOR_WORK[top.kind] === "studio" ? "Studio" : "the sources"}` : undefined}
        disabled={!onShow}
        onPress={() => {
          feel("choice");
          onShow?.(PANE_FOR_WORK[top.kind]);
        }}
      >
        <Text variant="small" numberOfLines={1} testID="working-strip-text">
          {words}
          {since ? <Elapsed since={since} /> : null}
        </Text>
        {more > 0 ? (
          <Text variant="caption" tone="muted">
            and {more} more
          </Text>
        ) : null}
      </Pressable>
      {top.stop ? (
        <Pressable
          testID="working-strip-stop"
          accessibilityRole="button"
          accessibilityLabel={top.stopping ? "Stopping" : "Stop"}
          aria-disabled={!!top.stopping}
          disabled={top.stopping}
          onPress={() => {
            feel("stop");
            top.stop?.();
          }}
          style={st.stop}
        >
          <Icon name="stop" size={16} />
          <Text variant="label">{top.stopping ? "Stopping…" : "Stop"}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** The answer's running clock: the only part that ticks, on the shared 1 s clock. */
function Elapsed({ since }: { since: number }) {
  const now = useSecondClock();
  return <Text variant="small">{` · ${formatElapsed(now - since)}`}</Text>;
}

const useStyles = makeStyles((c) => ({
  strip: { flexDirection: "row", alignItems: "center", gap: space[2], minHeight: 40, paddingHorizontal: space[4], paddingVertical: space[1], backgroundColor: c.panel, borderBottomWidth: 1, borderBottomColor: c.border },
  dot: { width: 8, height: 8, borderRadius: 4 },
  text: { flex: 1, minWidth: 0, minHeight: 32, justifyContent: "center" },
  stop: { flexDirection: "row", alignItems: "center", gap: space[1], minHeight: 44, paddingHorizontal: space[2] },
}));
