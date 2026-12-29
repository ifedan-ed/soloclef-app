// The automation builder (plan §2.6): new, or editing one (?id=). On a phone, stepped pages Basics → Tasks →
// Schedule → Models → Settings → Summary with Back and Next, the step chips
// a tap away; on a wide screen every step in one column with the summary
// beside it. "Edit as JSON" in the header switches to the raw payload and
// back (?mode=json opens on it). A failed Create lands on the first step
// with an error. Every automation is the account's own, so the form is
// always the owner's to fill.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";

import { Button } from "../../../ui/Button";
import { Header } from "../../../ui/Header";
import { KeyboardScroll } from "../../../ui/KeyboardRoom";
import { Notice } from "../../../ui/Notice";
import { Loading, Problem } from "../../../ui/Problem";
import { Screen } from "../../../ui/Screen";
import { Segmented } from "../../../ui/Segmented";
import { Text } from "../../../ui/Text";
import { makeStyles, useTheme } from "../../../ui/theme/ThemeProvider";
import { gutter, radius, space, TOUCH } from "../../../ui/theme/tokens";
import { feel } from "../../../ui/haptics";
import { useWide } from "../lib/layout";
import type { Automation } from "../model";
import { useAutomation, useAutomationScope, useNotebookChoices } from "../queries";
import { BasicsStep, ModelsStep, ScheduleStep, SettingsStep, SummaryStep, TasksStep } from "./BuilderSteps";
import { JsonMode } from "./JsonMode";
import { STEPS, stepIndex, stepsWithErrors, type StepId } from "./steps";
import { builderPurpose, useBuilder, type BuilderMode, type BuilderPurpose } from "./useBuilder";

export function BuilderScreen({ automationId, mode }: { automationId?: number; mode?: string }) {
  const scope = useAutomationScope();
  const automation = useAutomation(automationId ?? 0);
  const editing = automationId !== undefined;
  const title = editing ? "Edit automation" : "New automation";
  if (scope.loading || (editing && automation.isPending)) {
    return (
      <Screen edges={["top", "bottom", "left", "right"]} testID="screen-automation-builder">
        <Header title={title} />
        <Loading on testID="builder-loading" />
      </Screen>
    );
  }
  if (editing && !automation.data) {
    return (
      <Screen edges={["top", "bottom", "left", "right"]} testID="screen-automation-builder">
        <Header title={title} />
        {automation.error ? <Problem error={automation.error} fallback="Couldn't load the automation." onRetry={() => void automation.refetch()} testID="builder-error" /> : null}
      </Screen>
    );
  }
  if (!scope.ready) {
    return (
      <Screen edges={["top", "bottom", "left", "right"]} testID="screen-automation-builder">
        <Header title={title} />
        {scope.error ? <Problem error={scope.error} fallback="Couldn't load your account." testID="builder-error" /> : null}
      </Screen>
    );
  }
  return <Builder purpose={builderPurpose(automation.data as Automation | undefined)} initialMode={mode === "json" ? "json" : "form"} title={title} />;
}

function Builder({ purpose, initialMode, title }: { purpose: BuilderPurpose; initialMode: BuilderMode; title: string }) {
  const st = useStyles();
  const { colors } = useTheme();
  const wide = useWide();
  const b = useBuilder(purpose, initialMode);
  const notebooks = useNotebookChoices();
  const [step, setStep] = useState<StepId>("basics");
  const scroll = useRef<ScrollView>(null);
  const errorSteps = stepsWithErrors(b.errors);
  const at = stepIndex(step);
  const last = at === STEPS.length - 1;

  // A new step starts at the top. When every step comes into one column (a folding phone opened), the page goes to
  // the step that was open as soon as its new place is known (the section's onLayout below).
  const goTo = useRef<StepId | null>(null);
  useLayoutEffect(() => {
    goTo.current = wide ? step : null;
    // Only the layout's change moves the page there, not a step touched in the wide one.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wide]);
  useEffect(() => {
    if (!wide) scroll.current?.scrollTo({ y: 0, animated: false });
  }, [step, wide]);

  const go = (id: StepId) => {
    feel("choice");
    setStep(id);
  };
  const submit = async () => {
    if (b.mode === "json") return b.submitJson();
    const errors = await b.submitForm();
    if (errors) {
      const first = stepsWithErrors(errors)[0];
      if (first && !wide) setStep(first);
    }
  };
  const subtitle = purpose.kind === "edit" ? purpose.automation.name : undefined;

  const modeSwitch = (
    <Segmented<BuilderMode>
      value={b.mode}
      onChange={(m) => (m === "json" ? b.switchToJson() : b.switchToForm())}
      label="Form or JSON"
      style={st.modeSwitch}
      testID="builder-mode"
      options={[
        { value: "form", label: "Form", testID: "builder-mode-form" },
        { value: "json", label: "JSON", testID: "builder-mode-json" },
      ]}
    />
  );

  const placed = (id: StepId, y: number) => {
    if (!wide || goTo.current !== id) return;
    goTo.current = null;
    scroll.current?.scrollTo({ y, animated: false });
  };
  const sections: Record<StepId, React.ReactNode> = {
    basics: <BasicsStep form={b.form} errors={b.errors} patch={b.patchForm} />,
    tasks: <TasksStep form={b.form} errors={b.errors} notebooks={notebooks.data} patch={b.patchForm} />,
    schedule: <ScheduleStep form={b.form} errors={b.errors} patch={b.patchForm} />,
    models: <ModelsStep chatModel={b.chatModel} loading={b.chatModelLoading} value={b.form.models} errors={b.errors} onChange={(models) => b.patchForm({ models })} />,
    settings: <SettingsStep form={b.form} patch={b.patchForm} />,
    summary: <SummaryStep form={b.form} chatModel={b.chatModel} />,
  };

  const section = (id: StepId) => (
    // The step last touched among them all is the one a phone closed again shows.
    <Section key={id} id={id} titled={wide} onPlaced={placed} onTouchStart={wide ? () => setStep(id) : undefined}>
      {sections[id]}
    </Section>
  );

  const footer = (
    <View style={st.footer}>
      {b.mode === "form" && !wide ? (
        <>
          <Button label="Back" kind="secondary" disabled={at === 0 || b.submitting} onPress={() => go(STEPS[at - 1].id)} style={st.grow} testID="builder-back" />
          {last ? (
            <Button label={b.submitLabel} busy={b.submitting} feelAs="approve" onPress={() => void submit()} style={st.grow} testID="builder-submit" />
          ) : (
            <Button label="Next" onPress={() => go(STEPS[at + 1].id)} style={st.grow} testID="builder-next" />
          )}
        </>
      ) : (
        <Button label={b.submitLabel} busy={b.submitting} feelAs="approve" onPress={() => void submit()} style={st.grow} testID="builder-submit" />
      )}
    </View>
  );

  return (
    <Screen edges={["top", "bottom", "left", "right"]} testID="screen-automation-builder">
      <Header title={title} subtitle={subtitle} right={modeSwitch} />
      {b.mode === "form" && !wide ? (
        <View style={st.stepsBar}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.stepChips} accessibilityRole="tablist" accessibilityLabel="Builder steps">
            {STEPS.map((s, i) => {
              const on = s.id === step;
              const bad = errorSteps.includes(s.id);
              return (
                <Pressable
                  key={s.id}
                  testID={`builder-chip-${s.id}`}
                  accessibilityRole="tab"
                  accessibilityLabel={`${i + 1}. ${s.title}${bad ? ", needs attention" : ""}`}
                  aria-selected={on}
                  onPress={() => go(s.id)}
                  style={[st.chip, { borderColor: bad ? colors.dangerText : on ? colors.primary : colors.border, backgroundColor: on ? colors.primary : colors.bg }]}
                >
                  <Text variant="caption" style={{ color: on ? colors.primaryFg : bad ? colors.dangerText : colors.mutedFg }}>
                    {i + 1}. {s.title}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
          <Text variant="caption" tone="muted" style={st.stepLine} accessibilityLiveRegion="polite" testID="builder-step-line">
            Step {at + 1} of {STEPS.length} · {STEPS[at].title}
          </Text>
        </View>
      ) : null}
      <KeyboardScroll scrollRef={scroll} contentContainerStyle={[st.body, wide && st.wideBody]} footer={footer}>
        {b.mode === "json" ? (
          <View style={st.column}>
            <JsonMode text={b.jsonText} issues={b.jsonIssues} notice={b.jsonNotice} onChange={b.setJsonText} onFormat={b.formatJson} />
          </View>
        ) : (
          // The same views in both layouts, so a step keeps what is typed in it when the width changes.
          <View style={wide && st.wideColumns}>
            <View key="steps" style={wide && st.wideMain}>
              {STEPS.filter((s) => s.id !== "summary" && (wide || s.id === step)).map((s) => section(s.id))}
            </View>
            <View key="side" style={wide ? st.wideSide : st.column}>
              {wide || last ? section("summary") : null}
              {!wide && last && errorSteps.length ? (
                <Notice kind="error" testID="builder-errors-notice">
                  {`Fix ${errorSteps.map((id) => STEPS[stepIndex(id)].title).join(", ")} before creating.`}
                </Notice>
              ) : null}
              {(wide || last) && b.rootError ? (
                <Notice kind="error" testID="builder-root-error">
                  {b.rootError}
                </Notice>
              ) : null}
            </View>
          </View>
        )}
      </KeyboardScroll>
    </Screen>
  );
}

/** One step's fields; with every step in one column, under its title. */
function Section({ id, titled, onPlaced, onTouchStart, children }: { id: StepId; titled: boolean; onPlaced: (id: StepId, y: number) => void; onTouchStart?: () => void; children: React.ReactNode }) {
  const st = useStyles();
  return (
    <View style={st.section} onLayout={(e) => onPlaced(id, e.nativeEvent.layout.y)} onTouchStart={onTouchStart} testID={`builder-step-${id}`}>
      {titled ? (
        <Text key="title" variant="subheading" accessibilityRole="header">
          {STEPS[stepIndex(id)].title}
        </Text>
      ) : null}
      <View key="fields" style={st.column}>{children}</View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  grow: { flex: 1 },
  modeSwitch: { width: 150, marginRight: space[2] },
  stepsBar: { borderBottomWidth: 1, borderBottomColor: c.border, paddingBottom: space[1] },
  stepChips: { flexDirection: "row", gap: space[1], paddingHorizontal: gutter, paddingVertical: space[2] },
  chip: { minHeight: TOUCH - 10, paddingHorizontal: space[3], borderRadius: radius.pill, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  stepLine: { paddingHorizontal: gutter },
  body: { padding: gutter, paddingBottom: space[8] },
  wideBody: { paddingHorizontal: space[6] },
  column: { gap: space[3] },
  section: { gap: space[3], paddingBottom: space[4] },
  wideColumns: { flexDirection: "row", gap: space[6], alignItems: "flex-start" },
  wideMain: { flex: 2, minWidth: 0 },
  wideSide: { flex: 1, minWidth: 0, gap: space[3] },
  footer: { flexDirection: "row", gap: space[2], padding: gutter, paddingTop: space[2], borderTopWidth: 1, borderTopColor: c.border, backgroundColor: c.bg },
}));
