// One Studio output in the list, as the web's studio-output-row.tsx draws it:
// its kind's icon (a spinner while it is being made), its title, then the
// status (phase · progress, or Failed) and what it is (duration · format ·
// N sources · when). A finished one opens on tap; audio and video get Play;
// … opens the output's menu.
import { ActivityIndicator, Pressable, View } from "react-native";

import type { StudioOutput } from "../../lib/api/models";
import { formatDuration, isInFlight, isStudioKind } from "../../lib/studio/catalog";
import { KIND_LABELS, optionLabel, WORDS } from "../../lib/studio/labels";
import { relativeTime } from "../../lib/studio/relativeTime";
import { Icon } from "../../ui/Icon";
import { IconButton } from "../../ui/IconButton";
import { Text } from "../../ui/Text";
import { makeStyles, useTheme } from "../../ui/theme/ThemeProvider";
import { TOUCH } from "../../ui/theme/tokens";
import { useDelayedFlag } from "../../ui/useDelayedFlag";
import { outputStatus } from "../notebooks/working/fromOutputs";
import { openSheet } from "../sheets/catalog";
import { KIND_ICONS } from "./StudioPane";
import { studioBadge, studioRow, studioRowEndButtons } from "./studioRow";

/**
 * What the row says under the title: "8:07 · Deep Dive · 8 sources · 2 hours
 * ago". An output a notebook's chat made names no sources (it was made from
 * the conversation, not from a pick of sources), so it says nothing about
 * sources rather than "No sources", which would read as made from nothing.
 */
export function outputMeta(output: StudioOutput, now = new Date()): string {
  const kind = isStudioKind(output.kind) ? output.kind : null;
  const options = output.options as Record<string, unknown>;
  const format = kind && typeof options.format === "string" ? optionLabel(kind, "format", options.format) : kind === "infographic" && typeof options.style === "string" ? optionLabel(kind, "style", options.style) : (KIND_LABELS[output.kind] ?? output.kind);
  return [output.duration_seconds ? formatDuration(output.duration_seconds) : null, format, output.source_count ? WORDS.source_count(output.source_count) : null, relativeTime(output.created_at, now)].filter(Boolean).join(" · ");
}

export function OutputRow({ notebookId, output, onOpen }: { notebookId: number; output: StudioOutput; onOpen: () => void }) {
  const st = useStyles();
  const { colors } = useTheme();
  const inFlight = isInFlight(output.status);
  const spinner = useDelayedFlag(inFlight);
  const ready = output.status === "ready";
  const status = ready ? null : outputStatus(output);
  const playable = ready && (output.kind === "audio" || output.kind === "video");
  const kindIcon = isStudioKind(output.kind) ? KIND_ICONS[output.kind] : "studio";
  const label = [output.title, status, outputMeta(output)].filter(Boolean).join(", ");
  return (
    <View style={st.row} testID={`output-${output.id}`}>
      <View style={st.badge}>{spinner ? <ActivityIndicator size="small" color={colors.mutedFg} /> : <Icon name={kindIcon} size={18} color={colors.mutedFg} />}</View>
      <Pressable testID={`output-${output.id}-open`} accessibilityRole="button" accessibilityLabel={label} aria-disabled={!ready} disabled={!ready} onPress={onOpen} style={st.text}>
        <Text variant="label" numberOfLines={1}>
          {output.title}
        </Text>
        <Text variant="caption" tone="muted" numberOfLines={2}>
          {status ? (
            <Text variant="caption" tone={output.status === "failed" ? "danger" : "muted"} testID={`output-${output.id}-status`}>
              {output.status === "failed" ? "⚠ " : ""}
              {status}
              {" · "}
            </Text>
          ) : null}
          {outputMeta(output)}
        </Text>
      </Pressable>
      {playable ? <IconButton icon="play" label={WORDS.play} onPress={onOpen} testID={`output-${output.id}-play`} /> : null}
      <IconButton icon="ellipsis" label={WORDS.more_actions} onPress={() => openSheet("output-menu", { notebookId, outputId: output.id })} testID={`output-${output.id}-menu`} />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  // The Studio list's one row layout, shared with a note's row (studioRow.ts).
  row: { ...studioRow, ...studioRowEndButtons },
  badge: studioBadge(c),
  text: { flex: 1, minWidth: 0, minHeight: TOUCH, justifyContent: "center" },
}));
