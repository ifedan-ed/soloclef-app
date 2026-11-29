// Recent runs on the automation page (the web's automation-runs-section.tsx
// and run-row.tsx): the newest RUNS_SHOWN, live (queries.ts: read again on
// the change stream's notices, or polled while one is going), each with its status, when it started, how
// long it took and what fired it; a tap opens the run. A run still waiting
// or running has Cancel beside it (automations:execute), which asks first.
import { router } from "expo-router";
import { Pressable, View } from "react-native";

import { Button } from "../../ui/Button";
import { Card, CardTitle } from "../../ui/Card";
import { feel } from "../../ui/haptics";
import { Icon } from "../../ui/Icon";
import { Loading } from "../../ui/Problem";
import { Text } from "../../ui/Text";
import { makeStyles, useTheme } from "../../ui/theme/ThemeProvider";
import { radius, space, TOUCH } from "../../ui/theme/tokens";
import { openSheet } from "../sheets/catalog";
import { formatRelativeDate } from "./lib/relativeDate";
import { formatDuration } from "./lib/runDuration";
import { isRunInFlight, RUN_STATUS_WORDS } from "./lib/runOutcome";
import { RUNS_EMPTY_LINE, runSourceWords } from "./lib/words";
import type { Trigger } from "./model";
import { useAutomationMutations } from "./queries";
import type { RunRow } from "./runsLive";
import { RunStatusPill } from "./StatusPills";

/** The Cancel confirm's words, shared with the run page. */
export const CANCEL_RUN_WORDS = { title: "Cancel this run?", message: "It stops within a few seconds. Anything it already saved stays.", confirmLabel: "Cancel run", cancelLabel: "Keep running", busyLabel: "Cancelling…" } as const;

export function openCancelRun(automationId: number, runId: number, cancel: (vars: { id: number; runId: number }) => Promise<unknown>): void {
  openSheet("confirm-action", { ...CANCEL_RUN_WORDS, destructive: true, onConfirm: () => cancel({ id: automationId, runId }).then(() => undefined), fallbackError: "Couldn't cancel the run", testID: "cancel-run" });
}

export function RunsCard({ automationId, runs, total, loading, error, triggers, testID = "runs" }: {
  automationId: number;
  runs: readonly RunRow[] | undefined;
  total: number | undefined;
  loading: boolean;
  error: unknown;
  triggers: readonly Trigger[] | undefined;
  testID?: string;
}) {
  const st = useStyles();
  const { colors } = useTheme();
  const { cancelRun } = useAutomationMutations();
  return (
    <Card testID={testID}>
      <CardTitle
        title="Recent runs"
        subtitle="Most recent first. Tap a run for its steps, output and files."
        right={
          total !== undefined ? (
            <Text variant="caption" tone="muted" testID={`${testID}-total`}>
              {total} total
            </Text>
          ) : undefined
        }
      />
      <Loading on={loading} testID={`${testID}-loading`} />
      {error ? (
        <Text variant="small" tone="danger" accessibilityRole="alert" testID={`${testID}-error`}>
          Couldn&apos;t load runs.
        </Text>
      ) : null}
      {runs && runs.length === 0 ? (
        <View style={st.empty} testID={`${testID}-empty`}>
          <Icon name="clock" size={24} color={colors.mutedFg} />
          <Text variant="label">No runs yet</Text>
          <Text variant="caption" tone="muted" style={{ textAlign: "center" }}>
            {RUNS_EMPTY_LINE}
          </Text>
        </View>
      ) : null}
      {runs?.map((run) => {
        const duration = formatDuration(run.started_at, run.finished_at);
        const started = formatRelativeDate(run.started_at ?? run.created_at);
        const source = runSourceWords(run, triggers);
        const inFlight = isRunInFlight(run.status);
        const label = [`Run ${run.id}`, RUN_STATUS_WORDS[run.status]?.label ?? run.status, started, duration, source].filter(Boolean).join(", ");
        return (
          <View key={run.id} style={st.runRow}>
            <Pressable
              testID={`run-${run.id}`}
              accessibilityRole="button"
              accessibilityLabel={label}
              accessibilityHint="Opens the run"
              onPress={() => {
                feel("choice");
                router.push({ pathname: "/automation/[id]/runs/[runId]", params: { id: String(automationId), runId: String(run.id) } });
              }}
              style={({ pressed }) => [st.run, pressed && { backgroundColor: colors.muted }]}
            >
              <View style={st.runTop}>
                <RunStatusPill status={run.status} testID={`run-${run.id}-status`} />
                <Text variant="caption" tone="muted" numberOfLines={1} style={st.grow}>
                  {started}
                </Text>
                {duration ? (
                  <Text variant="caption" tone="muted" style={st.mono} testID={`run-${run.id}-duration`}>
                    {duration}
                  </Text>
                ) : null}
              </View>
              <View style={st.runBottom}>
                <Icon name={run.trigger_id == null ? "manual" : "schedule"} size={12} color={colors.mutedFg} />
                <Text variant="caption" tone="muted" testID={`run-${run.id}-source`}>
                  {source}
                </Text>
                {run.step_results?.length ? (
                  <Text variant="caption" tone="muted">
                    · {run.step_results.length} step{run.step_results.length === 1 ? "" : "s"}
                  </Text>
                ) : null}
              </View>
            </Pressable>
            {inFlight ? <Button small kind="ghost" label="Cancel" feelAs="stop" disabled={cancelRun.isPending} onPress={() => openCancelRun(automationId, run.id, cancelRun.mutateAsync)} testID={`run-${run.id}-cancel`} /> : null}
          </View>
        );
      })}
    </Card>
  );
}

const useStyles = makeStyles((c) => ({
  grow: { flex: 1, minWidth: 0 },
  runRow: { flexDirection: "row", alignItems: "center", gap: space[1] },
  run: { flex: 1, minWidth: 0, gap: space[1], padding: space[3], minHeight: TOUCH, borderRadius: radius.sm, borderWidth: 1, borderColor: c.border, backgroundColor: c.bg },
  runTop: { flexDirection: "row", alignItems: "center", gap: space[2] },
  runBottom: { flexDirection: "row", alignItems: "center", gap: 4 },
  mono: { fontVariant: ["tabular-nums"] },
  empty: { alignItems: "center", gap: space[1], padding: space[4], borderRadius: radius.sm, borderWidth: 1, borderStyle: "dashed", borderColor: c.border },
}));
