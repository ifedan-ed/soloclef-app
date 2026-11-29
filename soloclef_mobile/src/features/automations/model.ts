// The backend's automation shapes the app reads, by their names in
// openapi.json (lib/api/typed.ts), plus the typed view of a run's step
// result that the web keeps as an interface (contracts/types/automation.types.ts).
import type { Schemas } from "../../lib/api/typed";

export type AutomationSummary = Schemas["AutomationSummary"];
export type Automation = Schemas["AutomationDetail"];
export type AutomationDefinition = Schemas["AutomationDefinition-Output"];
export type AutomationDefinitionInput = Schemas["AutomationDefinition-Input"];
export type AutomationCreate = Schemas["AutomationCreate"];
export type AutomationUpdate = Schemas["AutomationUpdate"];
export type AutomationStatus = Schemas["AutomationStatus"];
export type AutomationList = Schemas["AutomationList"];
export type Trigger = Schemas["TriggerDetail"];
export type TriggerCreate = Schemas["TriggerCreate"];
export type TriggerUpdate = Schemas["TriggerUpdate"];
export type PlanStep = Schemas["PlanStep"];
export type Execution = Schemas["Execution"];
export type RunSummary = Schemas["app__automations__schemas__api__run__RunSummary"];
export type Run = Schemas["app__automations__schemas__api__run__RunDetail"];
export type RunList = Schemas["RunList"];
export type RunStatus = Schemas["RunStatus"];
export type DocumentTitle = Schemas["DocumentTitleRead"];
export type Folder = Schemas["FolderRead"];
export type Connector = Schemas["SearchSourceConnectorRead"];

/**
 * One entry of a run's `step_results`, as the web reads it (the server
 * writes action-specific payloads). For `agent_task`,
 * `result.final_message` is the agent's Markdown answer. Field access only;
 * nothing here is validated at run time.
 */
export interface RunStepResult {
  step_id: string;
  action: string;
  status: "succeeded" | "failed" | "needs_attention" | "skipped" | string;
  started_at?: string;
  finished_at?: string;
  attempts?: number;
  result?: {
    final_message?: string;
    agent_session_id?: string;
    retrieval_scope?: string;
    outcome?: { status?: string; reason?: string | null };
  } & Record<string, unknown>;
  error?: { message?: string; type?: string };
}

/** The step results of a run, read defensively from the server's untyped list. */
export function stepResultsOf(raw: unknown): RunStepResult[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((s): s is RunStepResult => !!s && typeof s === "object" && typeof (s as { step_id?: unknown }).step_id === "string");
}
