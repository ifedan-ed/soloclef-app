// The builder's steps (plan §2.6), each a section of the form: Basics,
// Tasks (with Run without asking for approvals), Schedule, Models, Settings,
// and the Summary of what will be made. On a phone one shows at a time; on
// a wide screen they stack with the summary beside them (BuilderScreen.tsx).
import { useState } from "react";
import { View } from "react-native";

import type { Notebook } from "../../../lib/api/models";
import { Button } from "../../../ui/Button";
import { Field } from "../../../ui/Field";
import { Pill } from "../../../ui/Pill";
import { Select } from "../../../ui/Select";
import { SwitchRow } from "../../../ui/SwitchRow";
import { Text } from "../../../ui/Text";
import { makeStyles } from "../../../ui/theme/ThemeProvider";
import { radius, space } from "../../../ui/theme/tokens";
import { ModelFields } from "../chat/ModelFields";
import { DESCRIPTION_MAX, emptyTask, NAME_MAX, RETRIES_MAX, scheduleToCron, TIMEOUT_MAX_SECONDS, type BuilderExecution, type BuilderForm, type BuilderModels, type BuilderSchedule, type BuilderTask } from "../lib/builderSchema";
import { BACKOFF_OPTIONS, CONCURRENCY_OPTIONS, concurrencyLabel } from "../lib/concurrencyOptions";
import { describeCron } from "../lib/describeCron";
import type { ModelChoice } from "../../settings/api";
import { modelWords } from "../lib/automationModel";
import { enumWords } from "../lib/planStep";
import { DEFAULT_SCHEDULE } from "../lib/scheduleBuilder";
import { NoSchedule, ScheduleEditor } from "./ScheduleEditor";
import { NumberField } from "./NumberField";
import { TaskCard } from "./TaskCard";
import { EMAIL_RESULT_LABEL } from "../lib/reachWording";

type Patch = (patch: Partial<BuilderForm>) => void;

export function BasicsStep({ form, errors, patch }: { form: BuilderForm; errors: Record<string, string>; patch: Patch }) {
  return (
    <>
      <Field label="Name" value={form.name} maxLength={NAME_MAX} counter={`${form.name.length}/${NAME_MAX}`} placeholder="Weekly research digest" onChangeText={(name) => patch({ name })} error={errors.name} autoCapitalize="sentences" returnKeyType="next" testID="builder-name" />
      <Field label="Description" optional multiline value={form.description ?? ""} maxLength={DESCRIPTION_MAX} placeholder="Summarize what changed and email me the highlights." hint="A short note about what this automation is for." onChangeText={(description) => patch({ description: description || null })} error={errors.description} testID="builder-description" />
    </>
  );
}

export function TasksStep({ form, errors, notebooks, patch }: { form: BuilderForm; errors: Record<string, string>; notebooks: readonly Notebook[] | undefined; patch: Patch }) {
  const st = useStyles();
  const tasks = form.tasks;
  const update = (i: number, p: Partial<BuilderTask>) => patch({ tasks: tasks.map((t, j) => (j === i ? { ...t, ...p } : t)) });
  const move = (i: number, by: -1 | 1) => {
    const target = i + by;
    if (target < 0 || target >= tasks.length) return;
    const next = [...tasks];
    [next[i], next[target]] = [next[target], next[i]];
    patch({ tasks: next });
  };
  return (
    <>
      <Text variant="small" tone="muted">
        Steps run one after another, in this order.
      </Text>
      {tasks.map((task, i) => (
        <TaskCard key={task.id} index={i} total={tasks.length} task={task} notebooks={notebooks} error={errors[`tasks.${i}.query`]} onChange={(p) => update(i, p)} onMoveUp={() => move(i, -1)} onMoveDown={() => move(i, 1)} onRemove={() => patch({ tasks: tasks.filter((_, j) => j !== i) })} testID={`builder-task-${i + 1}`} />
      ))}
      {errors.tasks ? (
        <Text variant="caption" tone="danger" accessibilityRole="alert" testID="builder-tasks-error">
          {errors.tasks}
        </Text>
      ) : null}
      <Button small kind="secondary" icon="plus" label="Add task" onPress={() => patch({ tasks: [...tasks, emptyTask()] })} style={st.self} testID="builder-add-task" />
      <SwitchRow label="Run without asking for approvals" detail="Tasks run automatically without asking for confirmation. Off, any approval the agent asks for is refused and the step can stall." value={form.unattended} onChange={(unattended) => patch({ unattended })} testID="builder-unattended" />
    </>
  );
}

export function ScheduleStep({ form, errors, patch }: { form: BuilderForm; errors: Record<string, string>; patch: Patch }) {
  const st = useStyles();
  if (!form.schedule) return <NoSchedule onAdd={() => patch({ schedule: { mode: "preset", model: { ...DEFAULT_SCHEDULE } } })} testID="builder-schedule" />;
  return (
    <>
      <ScheduleEditor schedule={form.schedule} timezone={form.timezone} error={errors.schedule} onScheduleChange={(schedule: BuilderSchedule) => patch({ schedule })} onTimezoneChange={(timezone) => patch({ timezone })} testID="builder-schedule" />
      <Button small kind="ghost" icon="close" label="Remove schedule" onPress={() => patch({ schedule: null })} style={st.self} testID="builder-schedule-remove" />
    </>
  );
}

export function ModelsStep({ chatModel, loading, value, errors, onChange }: { chatModel: ModelChoice | undefined; loading: boolean; value: BuilderModels; errors: Record<string, string>; onChange: (next: BuilderModels) => void }) {
  return (
    <>
      <Text variant="small" tone="muted">
        The model this automation&apos;s tasks run on. Keep your chat model to follow it as it changes, or choose one for this automation alone.
      </Text>
      {errors.models ? (
        <Text variant="caption" tone="danger" accessibilityRole="alert" testID="builder-models-error">
          {errors.models}
        </Text>
      ) : null}
      <ModelFields chatModel={chatModel} loading={loading} value={value} onChange={onChange} testID="builder-models" />
    </>
  );
}

export function SettingsStep({ form, patch }: { form: BuilderForm; patch: Patch }) {
  const st = useStyles();
  const [tagText, setTagText] = useState("");
  const ex = form.execution;
  const setEx = (p: Partial<BuilderExecution>) => patch({ execution: { ...ex, ...p } });
  const addTags = () => {
    const next = tagText.split(",").map((t) => t.trim()).filter(Boolean);
    if (next.length) patch({ tags: [...new Set([...form.tags, ...next])] });
    setTagText("");
  };
  return (
    <>
      <View style={st.pair}>
        <NumberField label="Time limit (seconds)" min={1} max={TIMEOUT_MAX_SECONDS} value={ex.timeoutSeconds} onChange={(v) => setEx({ timeoutSeconds: v ?? ex.timeoutSeconds })} hint={`For the whole run, up to ${TIMEOUT_MAX_SECONDS.toLocaleString()} (24 hours). A run still going at the limit is stopped and recorded as timed out.`} wrapStyle={st.grow} testID="builder-timeout" />
        <NumberField label="Max retries" min={0} max={RETRIES_MAX} value={ex.maxRetries} onChange={(v) => setEx({ maxRetries: v ?? ex.maxRetries })} hint={`Per step, 0–${RETRIES_MAX}.`} wrapStyle={st.grow} testID="builder-retries" />
      </View>
      <Select label="Retry backoff" options={BACKOFF_OPTIONS.map((o) => ({ value: o.value, label: o.label }))} value={ex.retryBackoff} onChange={(v) => setEx({ retryBackoff: v as BuilderExecution["retryBackoff"] })} testID="builder-backoff" />
      <Select label="If already running" hint={CONCURRENCY_OPTIONS.find((o) => o.value === ex.concurrency)?.hint} options={CONCURRENCY_OPTIONS.map((o) => ({ value: o.value, label: o.label, detail: o.hint }))} value={ex.concurrency} onChange={(v) => setEx({ concurrency: v as BuilderExecution["concurrency"] })} testID="builder-concurrency" />
      <View style={st.tags}>
        <Field label="Tags" optional value={tagText} placeholder="research, weekly" hint="Comma-separated; press return to add." autoCapitalize="none" onChangeText={setTagText} onSubmitEditing={addTags} onBlur={addTags} returnKeyType="done" blurOnSubmit={false} testID="builder-tags" />
        {form.tags.length ? (
          <View style={st.chips} testID="builder-tags-list">
            {form.tags.map((tag) => (
              <Button key={tag} small kind="outline" icon="close" label={tag} accessibilityHint="Removes the tag" onPress={() => patch({ tags: form.tags.filter((t) => t !== tag) })} testID={`builder-tag-${tag}`} />
            ))}
          </View>
        ) : null}
      </View>
      <SwitchRow label={EMAIL_RESULT_LABEL} detail="Sends the run's output to the account email of whoever created this automation each time it finishes, or a short email if it fails or needs attention." value={ex.emailResult} onChange={(emailResult) => setEx({ emailResult })} testID="builder-email" />
    </>
  );
}

/** What will be made (the web's builder-summary.tsx, with the models and settings too). */
export function SummaryStep({ form, chatModel }: { form: BuilderForm; chatModel: ModelChoice | undefined }) {
  const st = useStyles();
  const name = form.name.trim() || "Untitled automation";
  const schedule = form.schedule ? describeCron(scheduleToCron(form.schedule)) : null;
  const shown = form.tasks.slice(0, 2);
  const more = form.tasks.length - shown.length;
  return (
    <View style={st.summary} testID="builder-summary">
      <Text variant="subheading" accessibilityRole="header" numberOfLines={2} testID="builder-summary-name">
        {name}
      </Text>
      <Row label="Schedule">
        <Text variant="small" testID="builder-summary-schedule">
          {schedule ? `${schedule} · ${form.timezone}` : "No schedule: it won't run automatically"}
        </Text>
      </Row>
      <Row label={`${form.tasks.length} task${form.tasks.length === 1 ? "" : "s"}`}>
        {shown.map((t, i) => (
          <Text key={t.id} variant="small" numberOfLines={2}>
            {i + 1}. {t.query.trim() || "No instructions yet"}
          </Text>
        ))}
        {more > 0 ? (
          <Text variant="small" tone="muted">
            +{more} more task{more === 1 ? "" : "s"}
          </Text>
        ) : null}
      </Row>
      <Row label="Approvals">
        <Text variant="small">{form.unattended ? "Runs without approval prompts" : "Approval prompts are rejected"}</Text>
      </Row>
      <Row label="Model">
        <Text variant="small" testID="builder-summary-model">
          {modelWords(chatModel, form.models.chat)}
        </Text>
      </Row>
      <Row label="Settings">
        <Text variant="small">
          Time limit {form.execution.timeoutSeconds}s · {form.execution.maxRetries} retries, {enumWords(form.execution.retryBackoff).toLowerCase()} · {concurrencyLabel(form.execution.concurrency)}
          {form.execution.emailResult ? ` · ${EMAIL_RESULT_LABEL}` : ""}
        </Text>
        {form.tags.length ? (
          <View style={st.chips}>
            {form.tags.map((tag) => (
              <Pill key={tag} label={tag} icon="tag" />
            ))}
          </View>
        ) : null}
      </Row>
    </View>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  const st = useStyles();
  return (
    <View style={st.row}>
      <Text variant="caption" tone="muted">
        {label.toUpperCase()}
      </Text>
      {children}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  self: { alignSelf: "flex-start" },
  pair: { flexDirection: "row", flexWrap: "wrap", gap: space[3] },
  grow: { flexGrow: 1, flexBasis: 160 },
  tags: { gap: space[2] },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space[1] },
  summary: { gap: space[3], padding: space[3], borderRadius: radius.md, borderWidth: 1, borderColor: c.border, backgroundColor: c.panel },
  row: { gap: 2 },
}));
