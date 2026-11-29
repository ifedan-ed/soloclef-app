// One step of a run (the web's run-step-result-card.tsx): its action and id,
// its status, how long it took and how many attempts, a readable error
// (NeedsAttention and the time limits read as warnings), the agent's
// final_message drawn as Markdown (ui/markdown), and the full record
// behind View raw.
import { memo } from "react";
import { View } from "react-native";

import { Markdown } from "../../ui/markdown/Markdown";
import { Notice } from "../../ui/Notice";
import { Text } from "../../ui/Text";
import { makeStyles } from "../../ui/theme/ThemeProvider";
import { radius, space } from "../../ui/theme/tokens";
import { RawToggle } from "./JsonBlock";
import { formatDuration } from "./lib/runDuration";
import { describeRunError } from "./lib/runOutcome";
import type { RunStepResult } from "./model";
import { StepStatusPill } from "./StatusPills";

const NOTICE = { destructive: "error", warning: "warning", muted: "info" } as const;

export const StepResultCard = memo(function StepResultCard({ step, index, testID }: { step: RunStepResult; index: number; testID: string }) {
  const st = useStyles();
  const duration = formatDuration(step.started_at, step.finished_at);
  const attempts = step.attempts ?? 0;
  const message = typeof step.result?.final_message === "string" ? step.result.final_message : null;
  const errorMessage = step.error?.message;
  const kind = describeRunError(step.status === "needs_attention" ? "NeedsAttention" : step.error?.type, "Error");
  const reason = step.result?.outcome?.reason;
  return (
    <View style={st.card} testID={testID} accessibilityLabel={`Step ${index + 1}, ${step.action}, ${step.status}`}>
      <View style={st.head}>
        <View style={st.titles}>
          <Text variant="label" numberOfLines={1}>
            {step.action}
          </Text>
          <Text variant="caption" tone="muted" numberOfLines={1}>
            {step.step_id}
            {duration ? ` · ${duration}` : ""}
            {attempts > 1 ? ` · ${attempts} attempts` : ""}
          </Text>
        </View>
        <StepStatusPill status={step.status} testID={`${testID}-status`} />
      </View>
      {errorMessage ? (
        <Notice kind={NOTICE[kind.tone]} title={kind.title} testID={`${testID}-error`}>
          {errorMessage}
        </Notice>
      ) : reason && step.status !== "succeeded" ? (
        <Notice kind={NOTICE[kind.tone]} title={kind.title} testID={`${testID}-error`}>
          {reason}
        </Notice>
      ) : null}
      {message ? (
        <View style={st.message} testID={`${testID}-message`}>
          <Markdown text={message} />
        </View>
      ) : null}
      <RawToggle value={step} testID={`${testID}-raw`} />
    </View>
  );
});

const useStyles = makeStyles((c) => ({
  card: { gap: space[2], padding: space[3], borderRadius: radius.sm, borderWidth: 1, borderColor: c.border, backgroundColor: c.card },
  head: { flexDirection: "row", alignItems: "flex-start", gap: space[2] },
  titles: { flex: 1, minWidth: 0 },
  message: { padding: space[3], borderRadius: radius.sm, borderWidth: 1, borderColor: c.border, backgroundColor: c.bg },
}));
