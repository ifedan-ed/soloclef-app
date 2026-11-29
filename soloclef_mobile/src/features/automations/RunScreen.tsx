// A run (plan §2.6: "each task's result, files made, inputs, Cancel"): its
// status live, when it started and how long it took, what fired it; Cancel
// (with a confirm) while it waits or runs; then, outcome first as on the
// web's run-details-panel.tsx: the run's error (Timed out, Cancelled, Needs
// attention, or a failure), its output, each step's result with the agent's
// Markdown, the files it made (artifacts) and its resolved inputs. The heavy
// record comes from the REST API; status and steps move with the live
// interface while it runs.
import { useIsFocused } from "expo-router";
import { RefreshControl, ScrollView, View } from "react-native";

import { Button } from "../../ui/Button";
import { Card, CardTitle } from "../../ui/Card";
import { Header } from "../../ui/Header";
import { Notice } from "../../ui/Notice";
import { Empty, Loading, Problem } from "../../ui/Problem";
import { Screen } from "../../ui/Screen";
import { Text } from "../../ui/Text";
import { makeStyles } from "../../ui/theme/ThemeProvider";
import { usePullRefresh } from "../../ui/usePullRefresh";
import { gutter, space } from "../../ui/theme/tokens";
import { JsonBlock, RawToggle } from "./JsonBlock";
import { formatRelativeDate, fullDate } from "./lib/relativeDate";
import { formatDuration } from "./lib/runDuration";
import { describeRunError, isRunInFlight, runErrorHeading } from "./lib/runOutcome";
import { runSourceWords } from "./lib/words";
import { useAutomation, useAutomationMutations, useRun } from "./queries";
import { openCancelRun } from "./RunsCard";
import { StatusLine } from "./StatusLine";
import { RunStatusPill } from "./StatusPills";
import { StepResultCard } from "./StepResultCard";

const NOTICE = { destructive: "error", warning: "warning", muted: "info" } as const;

export function RunScreen({ automationId, runId }: { automationId: number; runId: number }) {
  const st = useStyles();
  const focused = useIsFocused();
  const automation = useAutomation(automationId);
  const { run, row, isPending, error, refetch } = useRun(automationId, runId, focused);
  const { cancelRun } = useAutomationMutations();
  // A pull shows the spinner until the run is read again (ui/usePullRefresh.ts); the page's own polls stay quiet.
  const pull = usePullRefresh(refetch);
  const valid = Number.isInteger(runId) && runId > 0;
  const steps = row?.step_results ?? [];
  const terminal = row ? !isRunInFlight(row.status) : false;
  const runError = run?.error && Object.keys(run.error).length > 0 ? run.error : null;
  const hasOutput = !!run?.output && Object.keys(run.output).length > 0;
  const hasInputs = !!run && Object.keys(run.inputs ?? {}).length > 0;
  const artifacts = run?.artifacts ?? [];
  return (
    <Screen edges={["top", "bottom", "left", "right"]} testID="screen-automation-run">
      <Header title={`Run #${runId}`} subtitle={automation.data?.name} />
      {!valid || (error && !row) ? (
        <Empty icon="warning" title="Run not found" testID="run-not-found" actions={<Button small kind="secondary" label="Retry" icon="refresh" onPress={() => void refetch()} testID="run-retry" />}>
          This run doesn&apos;t exist or you don&apos;t have access to it.
        </Empty>
      ) : (
        <ScrollView contentContainerStyle={st.body} refreshControl={<RefreshControl refreshing={pull.refreshing} onRefresh={pull.onRefresh} />}>
          <Loading on={isPending} testID="run-loading" />
          {error && row ? <Problem error={error} fallback="Couldn't refresh this run." onRetry={() => void refetch()} testID="run-stale" /> : null}
          {row ? (
            <>
              <Card testID="run-summary">
                <View style={st.statusRow}>
                  <RunStatusPill status={row.status} testID="run-status" />
                  {isRunInFlight(row.status) ? (
                    <Button small kind="outline" label="Cancel" feelAs="stop" busy={cancelRun.isPending} onPress={() => openCancelRun(automationId, runId, cancelRun.mutateAsync)} testID="run-cancel" />
                  ) : null}
                </View>
                <StatusLine label="Started" value={row.started_at ? fullDate(row.started_at) : "Not started yet"} hint={row.started_at ? formatRelativeDate(row.started_at) : undefined} />
                {row.finished_at ? <StatusLine label="Finished" value={fullDate(row.finished_at)} hint={formatDuration(row.started_at, row.finished_at) ?? undefined} /> : null}
                <StatusLine label="Fired by" value={runSourceWords(row, automation.data?.triggers)} />
              </Card>

              {runError ? <RunErrorCard error={runError} /> : null}

              {hasOutput ? (
                <Card testID="run-output">
                  <CardTitle title="Output" />
                  <JsonBlock value={run!.output} testID="run-output-json" />
                </Card>
              ) : null}

              <Card testID="run-steps">
                <CardTitle title={`Step results · ${steps.length}`} />
                {steps.length === 0 ? (
                  <Text variant="small" tone="muted" testID="run-steps-empty">
                    {terminal ? "No steps recorded." : "Waiting for the first step…"}
                  </Text>
                ) : (
                  steps.map((step, i) => <StepResultCard key={step.step_id ?? i} step={step} index={i} testID={`run-step-${i + 1}`} />)
                )}
              </Card>

              {artifacts.length > 0 ? (
                <Card testID="run-artifacts">
                  <CardTitle title={`Files made · ${artifacts.length}`} subtitle="Artifacts the run produced" />
                  <JsonBlock value={artifacts} testID="run-artifacts-json" />
                </Card>
              ) : null}
              {hasInputs ? (
                <Card testID="run-inputs">
                  <CardTitle title="Resolved inputs" />
                  <JsonBlock value={run!.inputs} testID="run-inputs-json" />
                </Card>
              ) : null}
              {!terminal ? (
                <Text variant="caption" tone="muted" style={st.note}>
                  Output, files and the resolved inputs appear once the run has finished.
                </Text>
              ) : null}
            </>
          ) : null}
        </ScrollView>
      )}
    </Screen>
  );
}

/** The run's own error, readable (the web's RunErrorSection): the heading by kind, the message, and the record behind View raw. */
function RunErrorCard({ error }: { error: Record<string, unknown> }) {
  const message = typeof error.message === "string" ? error.message : null;
  const type = typeof error.type === "string" ? error.type : undefined;
  const { title, tone } = describeRunError(type);
  return (
    <Card testID="run-error">
      <CardTitle title={runErrorHeading(type)} />
      {message ? (
        <Notice kind={NOTICE[tone]} title={title} testID="run-error-notice">
          {message}
        </Notice>
      ) : (
        <Notice kind={NOTICE[tone]} title={title} testID="run-error-notice" />
      )}
      <RawToggle value={error} testID="run-error-raw" />
    </Card>
  );
}

const useStyles = makeStyles(() => ({
  body: { padding: gutter, gap: space[3], paddingBottom: space[8] },
  statusRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space[2] },
  note: { textAlign: "center" },
}));
