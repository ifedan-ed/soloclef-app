// The "Summary" sheet of an answer's workings (the owner, 2026-12-02: progress
// only in the chat, the steps in a sheet; the same as Hearth Copilot's): one row per step, an icon
// joined to the next by a thin line, the step's title in the past tense and
// its own words under it (the query, the page, the command), the model's
// thoughts as dot rows ("Thinking…" while one is written, then its first
// line). A failed step is not listed (the owner: "No need for errors"): the
// model tries another way, and the answer says so if nothing worked.
//
// The chat shows none of this itself: while the answer works, one line names
// the step it is on (TurnTimeline.tsx); tapping it, or Summary under the
// finished answer (MessageActions.tsx), opens this sheet. It follows the
// answer live while it is open: the message comes from a LiveMessage the
// answer's view feeds on every render.
import { useEffect, useState, useSyncExternalStore } from "react";
import { ScrollView, View } from "react-native";

import { buildActivityLookup, getTraceLeafKind, firstToolIndexByActivityId } from "../../../lib/chat/timeline";
import { getActivityIcon } from "../../../lib/chat/toolWords";
import type { ChatMessage, ToolCallPart } from "../../../lib/chat/parts";
import { Icon, type IconName } from "../../../ui/Icon";
import { SheetHeader } from "../../../ui/sheets/Sheet";
import type { SheetContentProps } from "../../../ui/sheets/SheetHost";
import { Text } from "../../../ui/Text";
import { makeStyles, useTheme } from "../../../ui/theme/ThemeProvider";
import { space } from "../../../ui/theme/tokens";
import { stepLook } from "./stepLook";

/** An answer as it is now, and a way to hear when it changes (the sheet stays live while open). */
export type LiveMessage = { get: () => { message: ChatMessage; running: boolean }; subscribe: (fn: () => void) => () => void };

/**
 * A LiveMessage fed from the view that draws the answer: the message and
 * whether its turn runs, passed on after each render that changed them (an
 * effect, so a sheet never updates during another component's render).
 */
export function useLiveMessage(message: ChatMessage, running: boolean): LiveMessage {
  const [box] = useState(() => {
    const listeners = new Set<() => void>();
    let value = { message, running };
    return {
      live: {
        get: () => value,
        subscribe: (fn: () => void) => {
          listeners.add(fn);
          return () => listeners.delete(fn);
        },
      } as LiveMessage,
      set(next: { message: ChatMessage; running: boolean }) {
        if (next.message === value.message && next.running === value.running) return;
        value = next;
        listeners.forEach((fn) => fn());
      },
    };
  });
  useEffect(() => box.set({ message, running }), [box, message, running]);
  return box.live;
}

/** One row of the summary. */
export type SummaryRow =
  | { kind: "step"; key: string; title: string; detail: string | null; icon: IconName; running: boolean }
  | { kind: "thought"; key: string; text: string; running: boolean };

/** The words a step was about: its query, page or command, from the call's arguments (null when none reads well). */
export function stepDetail(part: ToolCallPart): string | null {
  const args = part.args ?? {};
  for (const key of ["query", "q", "queries", "url", "urls", "title", "name", "path", "command", "code", "prompt", "topic"]) {
    const v = args[key];
    const s = Array.isArray(v) ? v.filter((x) => typeof x === "string").join(", ") : typeof v === "string" ? v : "";
    const line = s.replace(/\s+/g, " ").trim();
    if (line) return line;
  }
  return null;
}

/** The rows for an answer: every step but the failed ones, and the thoughts, in order. */
export function summaryRows(message: ChatMessage, running: boolean): SummaryRow[] {
  const parts = message.parts;
  const journal = buildActivityLookup(parts);
  const firstIndices = firstToolIndexByActivityId(parts);
  const rows: SummaryRow[] = [];
  parts.forEach((part, index) => {
    const kind = getTraceLeafKind({ part, index, activities: journal.byId, firstActivityIndices: firstIndices });
    if (kind === "reasoning" && part.type === "reasoning") {
      const live = running && part.status === "running";
      const first = part.text.split("\n").map((l) => l.trim()).find(Boolean) ?? "";
      if (live || first) rows.push({ kind: "thought", key: `r${index}`, text: live ? "Thinking…" : first, running: live });
      return;
    }
    if (kind === "activity" && part.type === "tool-call") {
      const activity = journal.byId.get(part.metadata?.activityId as string);
      if (!activity) return;
      const look = stepLook(activity, running);
      if (look.status === "error" || look.status === "cancelled" || look.status === "interrupted") return;
      rows.push({ kind: "step", key: `s${index}`, title: look.title, detail: stepDetail(part), icon: getActivityIcon(activity.iconKey, activity.category), running: look.status === "running" });
    }
  });
  return rows;
}

/** Whether an answer has anything to summarise (the Summary button shows only then). */
export function hasSummary(message: ChatMessage): boolean {
  return summaryRows(message, false).length > 0;
}

export function SummarySheet({ props, close }: SheetContentProps<{ source: LiveMessage }>) {
  const st = useStyles();
  const { colors } = useTheme();
  const { message, running } = useSyncExternalStore(props.source.subscribe, props.source.get, props.source.get);
  const rows = summaryRows(message, running);
  return (
    <View>
      <SheetHeader title="Summary" onClose={() => close()} testID="chat-summary" />
      <ScrollView contentContainerStyle={st.list} testID="chat-summary-list">
        {rows.map((row, i) => {
          const last = i === rows.length - 1;
          return (
            <View key={row.key} style={st.row} accessible accessibilityLabel={row.kind === "step" ? `${row.title}${row.detail ? `, ${row.detail}` : ""}` : row.text} testID={row.kind === "step" ? "chat-summary-step" : "chat-summary-thought"}>
              <View style={st.rail}>
                {row.kind === "step" ? <Icon name={row.icon} size={18} color={colors.mutedFg} /> : <View style={[st.dot, { backgroundColor: colors.mutedFg }]} />}
                {last ? null : <View style={[st.line, { backgroundColor: colors.border }]} />}
              </View>
              <View style={st.body}>
                {row.kind === "step" ? (
                  <>
                    <Text>{row.title}</Text>
                    {row.detail ? (
                      <Text variant="small" tone="muted" numberOfLines={1}>
                        {row.detail}
                      </Text>
                    ) : null}
                  </>
                ) : (
                  <Text tone={row.running ? "muted" : "default"} numberOfLines={2}>
                    {row.text}
                  </Text>
                )}
              </View>
            </View>
          );
        })}
        {rows.length === 0 ? (
          <Text tone="muted" style={st.empty}>
            {running ? "Getting started…" : "No steps."}
          </Text>
        ) : null}
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles(() => ({
  list: { paddingHorizontal: space[4], paddingTop: space[3], paddingBottom: space[2] },
  row: { flexDirection: "row", gap: space[3], minHeight: 56 },
  rail: { width: 22, alignItems: "center" },
  dot: { width: 8, height: 8, borderRadius: 4, marginTop: 7 },
  line: { width: 1.5, flex: 1, marginTop: space[1], marginBottom: space[1] },
  body: { flex: 1, paddingBottom: space[3], gap: 2 },
  empty: { paddingVertical: space[3] },
}));
