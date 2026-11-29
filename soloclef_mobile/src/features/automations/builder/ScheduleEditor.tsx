// A schedule, edited (plan §2.6): a frequency preset with its time and days,
// or an advanced cron expression read back in words with its next runs in
// the timezone; and the timezone, from the bundled list. The builder's
// Schedule step and a trigger's editor both draw this. The model is the
// web's (lib/scheduleBuilder.ts; the cron is compiled on save).
import { useMemo } from "react";
import { Pressable, View } from "react-native";

import { Button } from "../../../ui/Button";
import { Field } from "../../../ui/Field";
import { Icon } from "../../../ui/Icon";
import { Select } from "../../../ui/Select";
import { Text } from "../../../ui/Text";
import { makeStyles, useTheme } from "../../../ui/theme/ThemeProvider";
import { radius, space, TOUCH } from "../../../ui/theme/tokens";
import { openSheet } from "../../sheets/catalog";
import { scheduleToCron, type BuilderSchedule } from "../lib/builderSchema";
import { cronProblem, nextRuns, wallClockLabel, zoneKnown } from "../lib/cronNext";
import { describeCron } from "../lib/describeCron";
import { DEFAULT_SCHEDULE, FREQUENCY_OPTIONS, fromCron, toCron, WEEKDAY_OPTIONS, type ScheduleFrequency, type ScheduleModel } from "../lib/scheduleBuilder";
import { NumberField } from "./NumberField";
import { TimeField } from "./TimeField";

export function ScheduleEditor({ schedule, timezone, error, onScheduleChange, onTimezoneChange, testID = "schedule" }: {
  schedule: BuilderSchedule;
  timezone: string;
  error?: string;
  onScheduleChange: (next: BuilderSchedule) => void;
  onTimezoneChange: (zone: string) => void;
  testID?: string;
}) {
  const st = useStyles();
  const { colors } = useTheme();
  const cron = scheduleToCron(schedule);
  const problem = schedule.mode === "cron" ? (cron ? cronProblem(cron) : null) : null;
  const words = cron && !problem ? describeCron(cron) : null;
  const next = useMemo(() => (cron && !problem && zoneKnown(timezone) ? nextRuns(cron, timezone) : []), [cron, problem, timezone]);
  return (
    <View style={st.wrap}>
      <View style={st.summary} testID={`${testID}-summary`} accessibilityRole="summary">
        <Icon name="schedule" size={18} color={colors.mutedFg} />
        <Text variant="label" style={st.grow} numberOfLines={2}>
          {words ?? (problem ? "Not a schedule yet" : "No schedule")}
        </Text>
        <Text variant="caption" tone="muted">
          {timezone}
        </Text>
      </View>
      {schedule.mode === "preset" ? (
        <PresetEditor model={schedule.model} testID={testID} onChange={(model) => onScheduleChange({ mode: "preset", model })} onSwitchToCron={() => onScheduleChange({ mode: "cron", cron: toCron(schedule.model) })} />
      ) : (
        <View style={st.block}>
          <Field
            label="Schedule expression"
            mono
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="0 9 * * 1-5"
            value={schedule.cron}
            onChangeText={(value) => onScheduleChange({ mode: "cron", cron: value })}
            hint="Five fields: minute hour day month weekday, as in 0 9 * * 1-5."
            error={error ?? problem}
            testID={`${testID}-cron`}
          />
          {words && words !== cron.trim() ? (
            <Text variant="small" tone="muted" testID={`${testID}-cron-words`}>
              Runs: {words}
            </Text>
          ) : null}
          <Pressable accessibilityRole="button" accessibilityLabel="Use the simple picker" onPress={() => onScheduleChange({ mode: "preset", model: fromCron(schedule.cron) ?? { ...DEFAULT_SCHEDULE } })} style={st.link} testID={`${testID}-to-preset`}>
            <Text variant="small" tone="brand">
              Use the simple picker
            </Text>
          </Pressable>
        </View>
      )}
      {next.length ? (
        <View style={st.next} testID={`${testID}-next`}>
          <Text variant="caption" tone="muted">
            NEXT RUNS · {timezone}
          </Text>
          {next.map((instant) => (
            <Text key={instant} variant="small">
              {wallClockLabel(instant, timezone)}
            </Text>
          ))}
        </View>
      ) : null}
      <View style={st.wrap}>
        <Text variant="label">Timezone</Text>
        <Pressable
          testID={`${testID}-timezone`}
          accessibilityRole="button"
          accessibilityLabel={`Timezone: ${timezone}`}
          accessibilityHint="Opens the list"
          onPress={() => openSheet("timezone", { value: timezone, onChoose: onTimezoneChange, testID: `${testID}-tz` })}
          style={({ pressed }) => [st.field, { borderColor: colors.input, backgroundColor: pressed ? colors.muted : colors.bg }]}
        >
          <Text numberOfLines={1} style={st.grow}>
            {timezone}
          </Text>
          <Icon name="down" size={18} color={colors.mutedFg} />
        </Pressable>
        {!zoneKnown(timezone) ? (
          <Text variant="caption" tone="warning" testID={`${testID}-timezone-unknown`}>
            This phone doesn&apos;t know that timezone; the server checks it when you save.
          </Text>
        ) : null}
      </View>
    </View>
  );
}

function PresetEditor({ model, onChange, onSwitchToCron, testID }: { model: ScheduleModel; onChange: (model: ScheduleModel) => void; onSwitchToCron: () => void; testID: string }) {
  const st = useStyles();
  const { colors } = useTheme();
  const weeklyNoDays = model.frequency === "weekly" && model.daysOfWeek.length === 0;
  return (
    <View style={st.block}>
      <Select label="Frequency" options={FREQUENCY_OPTIONS.map((o) => ({ value: o.value, label: o.label }))} value={model.frequency} onChange={(v) => onChange({ ...model, frequency: v as ScheduleFrequency })} testID={`${testID}-frequency`} />
      {model.frequency === "hourly" ? (
        <NumberField label="At minute" min={0} max={59} value={model.minute} onChange={(minute) => onChange({ ...model, minute: minute ?? model.minute })} hint="0–59" testID={`${testID}-minute`} />
      ) : (
        <TimeField hour={model.hour} minute={model.minute} onChange={(hour, minute) => onChange({ ...model, hour, minute })} testID={`${testID}-time`} />
      )}
      {model.frequency === "weekly" ? (
        <View style={st.wrap}>
          <Text variant="label">On days</Text>
          <View style={st.days} accessibilityRole="list">
            {WEEKDAY_OPTIONS.map((day) => {
              const on = model.daysOfWeek.includes(day.value);
              return (
                <Pressable
                  key={day.value}
                  testID={`${testID}-day-${day.value}`}
                  accessibilityRole="button"
                  accessibilityLabel={day.long}
                  aria-pressed={on}
                  onPress={() => onChange({ ...model, daysOfWeek: toggleDay(model.daysOfWeek, day.value) })}
                  style={[st.day, { borderColor: on ? colors.primary : colors.border, backgroundColor: on ? colors.primary : colors.bg }]}
                >
                  <Text variant="label" style={{ color: on ? colors.primaryFg : colors.mutedFg }}>
                    {day.short}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {weeklyNoDays ? (
            <Text variant="caption" tone="danger" accessibilityRole="alert" testID={`${testID}-days-error`}>
              Pick at least one day
            </Text>
          ) : null}
        </View>
      ) : null}
      {model.frequency === "monthly" ? (
        <NumberField label="Day of month" min={1} max={31} value={model.dayOfMonth} onChange={(dayOfMonth) => onChange({ ...model, dayOfMonth: dayOfMonth ?? model.dayOfMonth })} hint="1–31; a month without that day is skipped." testID={`${testID}-day-of-month`} />
      ) : null}
      <Pressable accessibilityRole="button" accessibilityLabel="Advanced: enter a schedule expression" onPress={onSwitchToCron} style={st.link} testID={`${testID}-to-cron`}>
        <Text variant="small" tone="brand">
          Advanced: enter a schedule expression
        </Text>
      </Pressable>
    </View>
  );
}

function toggleDay(days: number[], value: number): number[] {
  return days.includes(value) ? days.filter((d) => d !== value) : [...days, value].sort((a, b) => a - b);
}

/** "No schedule" with a button to add one (the builder's Schedule step with none). */
export function NoSchedule({ onAdd, testID = "schedule" }: { onAdd: () => void; testID?: string }) {
  const st = useStyles();
  const { colors } = useTheme();
  return (
    <View style={st.none} testID={`${testID}-none`}>
      <Icon name="noSchedule" size={28} color={colors.mutedFg} />
      <Text variant="label">No schedule</Text>
      <Text variant="small" tone="muted" style={{ textAlign: "center" }}>
        This automation won&apos;t run automatically until you add one.
      </Text>
      <Button small kind="outline" icon="plus" label="Add a schedule" onPress={onAdd} testID={`${testID}-add`} />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  wrap: { gap: space[2] },
  block: { gap: space[3] },
  grow: { flex: 1, minWidth: 0 },
  summary: { flexDirection: "row", alignItems: "center", gap: space[2], padding: space[3], borderRadius: radius.md, backgroundColor: c.panel },
  days: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  day: { minWidth: TOUCH, minHeight: 40, paddingHorizontal: space[3], borderRadius: radius.sm, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  link: { minHeight: TOUCH, justifyContent: "center", alignSelf: "flex-start" },
  next: { gap: 2, padding: space[3], borderRadius: radius.md, borderWidth: 1, borderColor: c.border },
  field: { flexDirection: "row", alignItems: "center", minHeight: TOUCH + 4, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space[3], gap: space[2] },
  none: { alignItems: "center", gap: space[2], padding: space[5], borderRadius: radius.lg, borderWidth: 1, borderStyle: "dashed", borderColor: c.border },
}));
