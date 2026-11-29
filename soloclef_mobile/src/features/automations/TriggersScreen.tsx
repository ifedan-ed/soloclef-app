// An automation's triggers (plan §2.6: "Create, edit, delete"): each one with
// its schedule in words, its switch and next fire; Edit opens the schedule
// editor on this page (frequency, time, days, cron, timezone; the web's
// trigger-card.tsx inline edit, with the builder's full picker); Remove asks
// first on a sheet; Add a trigger makes a schedule one (the only kind the
// backend registers for people to make). Roles: update for the switch, add
// and edit; delete for Remove.
import { useState } from "react";
import { ScrollView, Switch, View } from "react-native";

import { Button } from "../../ui/Button";
import { Card, CardActions } from "../../ui/Card";
import { Header } from "../../ui/Header";
import { Icon } from "../../ui/Icon";
import { KeyboardScroll } from "../../ui/KeyboardRoom";
import { Notice } from "../../ui/Notice";
import { Empty, Loading, Problem } from "../../ui/Problem";
import { Screen } from "../../ui/Screen";
import { Text } from "../../ui/Text";
import { makeStyles, useTheme } from "../../ui/theme/ThemeProvider";
import { gutter, space } from "../../ui/theme/tokens";
import { errorMessage } from "../../lib/api/errors";
import { openSheet } from "../sheets/catalog";
import { NoSchedule, ScheduleEditor } from "./builder/ScheduleEditor";
import { getDefaultTimezone, scheduleToCron, validateBuilderForm, type BuilderSchedule } from "./lib/builderSchema";
import { cronProblem } from "./lib/cronNext";
import { formatRelativeFutureDate, fullDate } from "./lib/relativeDate";
import { DEFAULT_SCHEDULE, fromCron } from "./lib/scheduleBuilder";
import { TRIGGERS_EMPTY_LINE, triggerWords } from "./lib/words";
import type { Trigger } from "./model";
import { triggerCreateRequest } from "./schemas";
import { useAutomation, useAutomationMutations } from "./queries";

/** A trigger's schedule as the editor holds it (a saved one read back; a new one on the defaults). */
export function triggerDraft(trigger: Trigger | null): { schedule: BuilderSchedule; timezone: string } {
  if (!trigger) return { schedule: { mode: "preset", model: { ...DEFAULT_SCHEDULE } }, timezone: getDefaultTimezone() };
  const cron = typeof trigger.params.cron === "string" ? trigger.params.cron : "";
  const timezone = typeof trigger.params.timezone === "string" ? trigger.params.timezone : "UTC";
  const model = fromCron(cron);
  return { schedule: model ? { mode: "preset", model } : { mode: "cron", cron }, timezone };
}

/** What stops a draft from being saved, if anything (the form's own rules, then the cron reader's). */
export function triggerDraftProblem(draft: { schedule: BuilderSchedule; timezone: string }): string | null {
  const errors = validateBuilderForm({ name: "x", description: null, tasks: [{ id: "t", query: "x", mentions: [], maxRetries: null, timeoutSeconds: null, scope: "documents", notebookId: null, saveToNotebookId: null }], unattended: true, schedule: draft.schedule, timezone: draft.timezone, execution: { timeoutSeconds: 600, maxRetries: 2, retryBackoff: "exponential", concurrency: "drop_if_running", emailResult: false }, tags: [], goal: null, models: { chat: null } });
  if (errors.schedule) return errors.schedule;
  return cronProblem(scheduleToCron(draft.schedule));
}

export function TriggersScreen({ automationId }: { automationId: number }) {
  const st = useStyles();
  const { colors } = useTheme();
  const automation = useAutomation(automationId);
  const { addTrigger, updateTrigger, removeTrigger } = useAutomationMutations();
  // null: nothing open; "new": adding; a number: that trigger being edited.
  const [editing, setEditing] = useState<null | "new" | number>(null);
  const [draft, setDraft] = useState(() => triggerDraft(null));
  const [issue, setIssue] = useState<string | null>(null);
  const triggers = automation.data?.triggers ?? [];
  const open = (what: "new" | number) => {
    setDraft(triggerDraft(what === "new" ? null : (triggers.find((t) => t.id === what) ?? null)));
    setIssue(null);
    setEditing(what);
  };
  const save = async () => {
    const problem = triggerDraftProblem(draft);
    if (problem) return setIssue(problem);
    const params = { cron: scheduleToCron(draft.schedule), timezone: draft.timezone };
    setIssue(null);
    try {
      if (editing === "new") {
        const body = triggerCreateRequest.parse({ type: "schedule", params, static_inputs: {}, enabled: true });
        await addTrigger.mutateAsync({ id: automationId, body });
      } else if (typeof editing === "number") {
        await updateTrigger.mutateAsync({ id: automationId, triggerId: editing, body: { params } });
      }
      setEditing(null);
    } catch (e) {
      setIssue(errorMessage(e, "Couldn't save the trigger."));
    }
  };
  const remove = (trigger: Trigger) => {
    const w = triggerWords(trigger);
    openSheet("confirm-action", {
      title: "Remove this trigger?",
      message: `${w.label}${w.timezone ? ` · ${w.timezone}` : ""} will be detached. The automation itself stays, but it won't fire on this trigger anymore.`,
      confirmLabel: "Remove",
      busyLabel: "Removing…",
      destructive: true,
      onConfirm: () => removeTrigger.mutateAsync({ id: automationId, triggerId: trigger.id }).then(() => undefined),
      fallbackError: "Failed to remove trigger",
      testID: "trigger-remove",
    });
  };
  const busy = addTrigger.isPending || updateTrigger.isPending;

  if (editing !== null) {
    return (
      <Screen edges={["top", "bottom", "left", "right"]} testID="screen-automation-triggers">
        <Header title={editing === "new" ? "New trigger" : "Edit trigger"} subtitle={automation.data?.name} onBack={() => setEditing(null)} />
        <KeyboardScroll
          contentContainerStyle={st.body}
          footer={
            <View style={st.footer}>
              <Button label="Cancel" kind="secondary" disabled={busy} onPress={() => setEditing(null)} style={st.grow} testID="trigger-editor-cancel" />
              <Button label={editing === "new" ? "Add trigger" : "Save"} busy={busy} onPress={() => void save()} style={st.grow} testID="trigger-editor-save" />
            </View>
          }
        >
          <ScheduleEditor schedule={draft.schedule} timezone={draft.timezone} onScheduleChange={(schedule) => setDraft((d) => ({ ...d, schedule }))} onTimezoneChange={(timezone) => setDraft((d) => ({ ...d, timezone }))} testID="trigger-editor" />
          {issue ? (
            <Notice kind="error" testID="trigger-editor-issue">
              {issue}
            </Notice>
          ) : null}
        </KeyboardScroll>
      </Screen>
    );
  }

  return (
    <Screen edges={["top", "bottom", "left", "right"]} testID="screen-automation-triggers">
      <Header title="Triggers" subtitle={automation.data?.name} />
      <ScrollView contentContainerStyle={st.body}>
        <Loading on={automation.isPending} />
        {automation.error ? <Problem error={automation.error} fallback="Couldn't load the automation." onRetry={() => void automation.refetch()} /> : null}
        {automation.data && triggers.length === 0 ? (
          <Empty icon="noSchedule" title="No triggers attached" testID="triggers-empty">
            {TRIGGERS_EMPTY_LINE}
          </Empty>
        ) : null}
        {triggers.map((trigger) => {
          const w = triggerWords(trigger);
          const next = trigger.next_fire_at ? formatRelativeFutureDate(trigger.next_fire_at) : null;
          return (
            <Card key={trigger.id} testID={`trigger-${trigger.id}`}>
              <View style={st.row}>
                <Icon name="schedule" size={18} color={colors.mutedFg} />
                <View style={st.grow}>
                  <Text variant="label" testID={`trigger-${trigger.id}-words`}>
                    {w.label}
                  </Text>
                  <Text variant="caption" tone="muted">
                    {[w.timezone, typeof trigger.params.cron === "string" ? trigger.params.cron : null].filter(Boolean).join(" · ")}
                  </Text>
                </View>
                <Switch
                  testID={`trigger-${trigger.id}-switch`}
                  value={trigger.enabled}
                  disabled={updateTrigger.isPending}
                  onValueChange={(enabled) => updateTrigger.mutate({ id: automationId, triggerId: trigger.id, body: { enabled } })}
                  accessibilityLabel={`Trigger ${w.label}`}
                  trackColor={{ true: colors.brand }}
                  thumbColor={trigger.enabled ? colors.primaryFg : undefined}
                />
              </View>
              {next ? (
                <Text variant="caption" tone={trigger.enabled ? "default" : "muted"} accessibilityLabel={`Next fire: ${fullDate(trigger.next_fire_at!)}`} testID={`trigger-${trigger.id}-next`}>
                  Next fire: {next}
                </Text>
              ) : trigger.enabled ? null : (
                <Text variant="caption" tone="muted">
                  Off: it won&apos;t fire until it is switched on.
                </Text>
              )}
              <CardActions>
                <Button small kind="secondary" icon="edit" label="Edit" onPress={() => open(trigger.id)} testID={`trigger-${trigger.id}-edit`} />
                <Button small kind="ghost" icon="delete" label="Remove" feelAs="delete" onPress={() => remove(trigger)} testID={`trigger-${trigger.id}-remove`} />
              </CardActions>
            </Card>
          );
        })}
        {automation.data ? <Button icon="plus" label="Add a trigger" kind={triggers.length ? "secondary" : "primary"} onPress={() => open("new")} testID="triggers-add" /> : null}
        {automation.data && triggers.length === 0 ? <NoSchedule onAdd={() => open("new")} testID="triggers-none" /> : null}
      </ScrollView>
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  body: { padding: gutter, gap: space[3], paddingBottom: space[8] },
  row: { flexDirection: "row", alignItems: "center", gap: space[2] },
  grow: { flex: 1, minWidth: 0 },
  footer: { flexDirection: "row", gap: space[2], padding: gutter, paddingTop: space[2], borderTopWidth: 1, borderTopColor: c.border, backgroundColor: c.bg },
}));
