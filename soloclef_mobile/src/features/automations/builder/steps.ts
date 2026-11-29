// The builder's steps on a phone (plan §2.6: Basics → Tasks → Schedule →
// Models → Settings → Summary), and which step a field's error belongs to,
// so a failed submit jumps to the first step that needs attention. Pure:
// tests/automations-builder-screen.test.ts.
export type StepId = "basics" | "tasks" | "schedule" | "models" | "settings" | "summary";

export const STEPS: readonly { id: StepId; title: string }[] = [
  { id: "basics", title: "Basics" },
  { id: "tasks", title: "Tasks" },
  { id: "schedule", title: "Schedule" },
  { id: "models", title: "Model" },
  { id: "settings", title: "Settings" },
  { id: "summary", title: "Summary" },
];

/** The step a form error (validateBuilderForm's keys) is shown on. */
export function stepOfError(key: string): StepId {
  if (key === "name" || key === "description") return "basics";
  if (key === "tasks" || key.startsWith("tasks.")) return "tasks";
  if (key === "schedule" || key === "timezone") return "schedule";
  if (key === "models") return "models";
  if (key === "execution" || key === "tags") return "settings";
  return "summary";
}

/** The steps that have an error, in order; the first is where a failed submit lands. */
export function stepsWithErrors(errors: Record<string, string>): StepId[] {
  const hit = new Set(Object.keys(errors).map(stepOfError));
  return STEPS.map((s) => s.id).filter((id) => hit.has(id));
}

export function stepIndex(id: StepId): number {
  return STEPS.findIndex((s) => s.id === id);
}
