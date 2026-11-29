// The pills: an automation's status (Active, Paused, Archived) and a run's
// (Pending … Timed out), in the web's words and tones (lib/words.ts,
// lib/runOutcome.ts). A running run's pill spins.
import { ActivityIndicator, View } from "react-native";

import { known, plainWords } from "../../lib/api/openEnum";
import { Pill } from "../../ui/Pill";
import { Text } from "../../ui/Text";
import { makeStyles, useTheme } from "../../ui/theme/ThemeProvider";
import { radius, space } from "../../ui/theme/tokens";
import { RUN_STATUS_WORDS, STEP_STATUS_WORDS } from "./lib/runOutcome";
import { AUTOMATION_STATUS_WORDS } from "./lib/words";
import type { AutomationStatus, RunStatus } from "./model";

export function AutomationStatusPill({ status, testID }: { status: AutomationStatus; testID?: string }) {
  // A status this build has no words for (the server added one): its own name in plain words, muted.
  const w = known(AUTOMATION_STATUS_WORDS, status) ?? { label: plainWords(status), tone: "muted" as const };
  return <Pill label={w.label} tone={w.tone} testID={testID} />;
}

const RUN_ICONS = { pending: "clock", running: "running", succeeded: "succeeded", failed: "runFailed", needs_attention: "warning", cancelled: "cancelled", timed_out: "timedOut" } as const;

export function RunStatusPill({ status, testID }: { status: RunStatus; testID?: string }) {
  const st = useStyles();
  const { colors } = useTheme();
  const w = known(RUN_STATUS_WORDS, status) ?? { label: plainWords(status), tone: "muted" as const, spinning: false };
  if (w.spinning) {
    return (
      <View style={[st.spinning, { borderColor: colors.brandText }]} testID={testID} accessibilityLabel={w.label}>
        <ActivityIndicator size={10} color={colors.brandText} />
        <Text variant="caption" tone="brand">
          {w.label}
        </Text>
      </View>
    );
  }
  return <Pill label={w.label} tone={w.tone} icon={known(RUN_ICONS, status)} testID={testID} />;
}

export function StepStatusPill({ status, testID }: { status: string; testID?: string }) {
  const w = known(STEP_STATUS_WORDS, status) ?? { label: plainWords(status), tone: "muted" as const };
  const icon = known(RUN_ICONS, status) ?? (status === "skipped" ? "skipped" : undefined);
  return <Pill label={w.label} tone={w.tone} icon={icon === "running" ? undefined : icon} testID={testID} />;
}

const useStyles = makeStyles((c) => ({
  spinning: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", borderRadius: radius.pill, borderWidth: 1, paddingHorizontal: space[2], paddingVertical: 2, backgroundColor: c.bg },
}));
