// The automation's saved definition, in words (the web's
// automation-definition-section.tsx): the goal, tags, inputs, each plan
// step as a card (its task, what it may use, its notebook, where it saves,
// mentions, retries, timeout), and the execution defaults under "Advanced
// options". Editing happens in the builder; nothing raw is shown here.
import { useState } from "react";
import { Pressable, View } from "react-native";

import type { Notebook } from "../../lib/api/models";
import { Card, CardTitle } from "../../ui/Card";
import { Pill } from "../../ui/Pill";
import { Text } from "../../ui/Text";
import { makeStyles } from "../../ui/theme/ThemeProvider";
import { radius, space, TOUCH } from "../../ui/theme/tokens";
import { concurrencyLabel } from "./lib/concurrencyOptions";
import { enumWords, stepDetails, stepTitle } from "./lib/planStep";
import type { AutomationDefinition, Execution, PlanStep } from "./model";

export function DefinitionCard({ definition, notebooks, testID = "definition" }: { definition: AutomationDefinition; notebooks?: readonly Notebook[]; testID?: string }) {
  const st = useStyles();
  const [advanced, setAdvanced] = useState(false);
  const tags = definition.metadata?.tags ?? [];
  const inputs = inputFields(definition.inputs?.schema);
  const notebookName = (id: number) => notebooks?.find((n) => n.id === id)?.title ?? null;
  const stepCount = `${definition.plan.length} step${definition.plan.length === 1 ? "" : "s"}`;
  return (
    <Card testID={testID}>
      <CardTitle title="Automation details" />
      {definition.goal ? (
        <Labelled label="Goal">
          <Text variant="small">{definition.goal}</Text>
        </Labelled>
      ) : null}
      {tags.length ? (
        <Labelled label="Tags">
          <View style={st.tags} testID={`${testID}-tags`}>
            {tags.map((tag) => (
              <Pill key={tag} label={tag} icon="tag" />
            ))}
          </View>
        </Labelled>
      ) : null}
      {definition.inputs ? (
        <Labelled label="Inputs">
          {inputs.length === 0 ? (
            <Text variant="small" tone="muted">
              No extra inputs are required.
            </Text>
          ) : (
            <View style={st.inputs}>
              {inputs.map((f) => (
                <View key={f.name} style={st.inputRow}>
                  <View style={st.grow}>
                    <Text variant="label">{f.name}</Text>
                    {f.description ? (
                      <Text variant="caption" tone="muted">
                        {f.description}
                      </Text>
                    ) : null}
                  </View>
                  <Text variant="caption" tone="muted">
                    {f.type}
                    {f.required ? " · required" : ""}
                  </Text>
                </View>
              ))}
            </View>
          )}
        </Labelled>
      ) : null}
      <Labelled label={`Plan · ${stepCount}`}>
        <View style={st.steps}>
          {definition.plan.map((step, i) => (
            <StepCard key={step.step_id} step={step} index={i} notebookName={notebookName} testID={`${testID}-step-${i + 1}`} />
          ))}
        </View>
      </Labelled>
      <Pressable accessibilityRole="button" accessibilityLabel={advanced ? "Hide advanced options" : "Advanced options"} aria-expanded={advanced} onPress={() => setAdvanced((v) => !v)} style={st.link} testID={`${testID}-advanced`}>
        <Text variant="small" tone="brand">
          {advanced ? "Hide advanced options" : "Advanced options"}
        </Text>
      </Pressable>
      {advanced ? (
        <View style={st.advanced} testID={`${testID}-execution`}>
          <Text variant="caption" tone="muted">
            EXECUTION DEFAULTS
          </Text>
          <ExecutionSummary execution={definition.execution ?? ({} as Execution)} />
        </View>
      ) : null}
    </Card>
  );
}

function StepCard({ step, index, notebookName, testID }: { step: PlanStep; index: number; notebookName: (id: number) => string | null; testID: string }) {
  const st = useStyles();
  const details = stepDetails(step, notebookName);
  return (
    <View style={st.step} testID={testID}>
      <View style={st.number} accessibilityElementsHidden importantForAccessibility="no">
        <Text variant="caption" tone="muted">
          {index + 1}
        </Text>
      </View>
      <View style={st.grow}>
        <Text variant="label" accessibilityLabel={`Step ${index + 1}: ${stepTitle(step)}`}>
          {stepTitle(step)}
        </Text>
        {details.map((d) => (
          <Text key={d.label} variant="caption" tone="muted">
            {d.label}: <Text variant="caption">{d.value}</Text>
          </Text>
        ))}
      </View>
    </View>
  );
}

/** The execution defaults in a grid (the web's execution-summary.tsx). */
export function ExecutionSummary({ execution }: { execution: Execution }) {
  const st = useStyles();
  const items: [string, string][] = [
    ["Timeout", `${execution.timeout_seconds ?? 600}s`],
    ["Max retries", String(execution.max_retries ?? 2)],
    ["Retry backoff", enumWords(execution.retry_backoff ?? "exponential")],
    ["If already running", concurrencyLabel(execution.concurrency ?? "drop_if_running")],
  ];
  if (execution.email_result) items.push(["Email result", "On"]);
  const onFailure = execution.on_failure?.length ?? 0;
  if (onFailure > 0) items.push(["On failure", `${onFailure} step${onFailure === 1 ? "" : "s"}`]);
  return (
    <View style={st.grid}>
      {items.map(([label, value]) => (
        <View key={label} style={st.cell} accessibilityLabel={`${label}: ${value}`}>
          <Text variant="caption" tone="muted">
            {label}
          </Text>
          <Text variant="small">{value}</Text>
        </View>
      ))}
    </View>
  );
}

function Labelled({ label, children }: { label: string; children: React.ReactNode }) {
  const st = useStyles();
  return (
    <View style={st.labelled}>
      <Text variant="caption" tone="muted" accessibilityRole="header">
        {label.toUpperCase()}
      </Text>
      {children}
    </View>
  );
}

/** The fields of an inputs schema, for the read-only preview (the web's inputs-schema-preview.tsx). */
export function inputFields(schema: Record<string, unknown> | undefined): { name: string; type: string; description?: string; required: boolean }[] {
  const properties = schema?.properties;
  if (!properties || typeof properties !== "object" || Array.isArray(properties)) return [];
  const required = new Set(Array.isArray(schema?.required) ? (schema!.required as unknown[]) : []);
  return Object.entries(properties as Record<string, unknown>).map(([name, value]) => {
    const field = (value && typeof value === "object" && !Array.isArray(value) ? value : {}) as Record<string, unknown>;
    const t = field.type;
    return { name, type: Array.isArray(t) ? t.join(" or ") : typeof t === "string" ? t : "value", description: typeof field.description === "string" ? field.description : undefined, required: required.has(name) };
  });
}

const useStyles = makeStyles((c) => ({
  grow: { flex: 1, minWidth: 0, gap: 2 },
  labelled: { gap: space[1], paddingTop: space[1] },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: space[1] },
  inputs: { borderRadius: radius.sm, borderWidth: 1, borderColor: c.border },
  inputRow: { flexDirection: "row", alignItems: "flex-start", gap: space[2], padding: space[2], borderBottomWidth: 1, borderBottomColor: c.border },
  steps: { gap: space[2] },
  step: { flexDirection: "row", gap: space[2], padding: space[3], borderRadius: radius.sm, borderWidth: 1, borderColor: c.border, backgroundColor: c.bg },
  number: { width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: c.muted },
  link: { minHeight: TOUCH, justifyContent: "center", alignSelf: "flex-start" },
  advanced: { gap: space[2], padding: space[3], borderRadius: radius.sm, borderWidth: 1, borderColor: c.border },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: space[3] },
  cell: { minWidth: 120, gap: 2 },
}));
