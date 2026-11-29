// A plan step in words for the automation page: its title (the task's
// query), and the details that are set (approval, what it may use, its
// notebook, where it saves, mentions, retries, timeout). A copy of the web's
// plan-step-card.tsx logic (tests/automations-web.test.ts).
import type { PlanStep } from "../model";

export type StepDetail = { label: string; value: string };

type Params = Record<string, unknown>;

const asRecord = (value: unknown): Params => (value && typeof value === "object" && !Array.isArray(value) ? (value as Params) : {});

export function stepTitle(step: PlanStep): string {
  const params = asRecord(step.params);
  if (step.action === "agent_task") return readString(params, "query") ?? "Run an agent task";
  return sentenceCase(step.action.replace(/_/g, " "));
}

/** The step's reach in words (a mentioned connector adds the web). */
export function describeReach(params: Params): string {
  const scope = params.retrieval_scope;
  const mentionsConnector = Array.isArray(params.mentioned_connector_ids) && params.mentioned_connector_ids.length > 0;
  if (scope === "web") return "The web only";
  if (scope === "all" || mentionsConnector) return "Your documents and the web";
  return "Your documents";
}

export function stepDetails(step: PlanStep, notebookName: (id: number) => string | null = () => null): StepDetail[] {
  const details: StepDetail[] = [];
  const params = asRecord(step.params);
  if (step.action === "agent_task") {
    if (typeof params.auto_approve_all === "boolean") {
      details.push({ label: "Approval", value: params.auto_approve_all ? "Auto-approve agent actions" : "Ask before actions" });
    }
    details.push({ label: "Can use", value: describeReach(params) });
    if (typeof params.notebook_id === "number") {
      details.push({ label: "Notebook", value: notebookName(params.notebook_id) ?? `Only notebook #${params.notebook_id}` });
    }
    if (typeof params.save_to_notebook_id === "number") {
      details.push({ label: "Saves to notebook", value: notebookName(params.save_to_notebook_id) ?? `Notebook #${params.save_to_notebook_id}` });
    }
    const mentions = summarizeMentions(params);
    if (mentions) details.push({ label: "Mentions", value: mentions });
  } else {
    const readable = Object.entries(params)
      .filter(([, value]) => value !== null && value !== undefined && value !== "")
      .map(([key, value]) => `${sentenceCase(key.replace(/_/g, " "))}: ${formatValue(value)}`);
    if (readable.length > 0) details.push({ label: "Details", value: readable.join(" · ") });
  }
  if (step.when) details.push({ label: "Runs when", value: step.when });
  if (step.output_as) details.push({ label: "Saves output as", value: step.output_as });
  if (step.max_retries != null) details.push({ label: "Max retries", value: String(step.max_retries) });
  if (step.timeout_seconds != null) details.push({ label: "Timeout", value: `${step.timeout_seconds}s` });
  return details;
}

function readString(params: Params, key: string): string | null {
  const value = params[key];
  return typeof value === "string" && value.trim() ? value : null;
}

function summarizeMentions(params: Params): string | null {
  const parts: string[] = [];
  addTitles(parts, params.mentioned_documents, "Documents and folders");
  addTitles(parts, params.mentioned_connectors, "Connectors");
  if (parts.length === 0) {
    addCount(parts, params.mentioned_document_ids, "document");
    addCount(parts, params.mentioned_folder_ids, "folder");
    addCount(parts, params.mentioned_connector_ids, "connector");
  }
  return parts.length > 0 ? parts.join(", ") : null;
}

function addTitles(parts: string[], value: unknown, label: string): void {
  if (!Array.isArray(value) || value.length === 0) return;
  const titles = value
    .map((entry) => {
      const record = asRecord(entry);
      const title = typeof record.title === "string" ? record.title : null;
      const account = typeof record.account_name === "string" ? record.account_name : null;
      return title ?? account;
    })
    .filter((t): t is string => !!t);
  if (titles.length) parts.push(`${label}: ${titles.join(", ")}`);
}

function addCount(parts: string[], value: unknown, singular: string): void {
  if (!Array.isArray(value) || value.length === 0) return;
  parts.push(`${value.length} ${singular}${value.length === 1 ? "" : "s"}`);
}

function sentenceCase(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function formatValue(value: unknown): string {
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "string" || typeof value === "number") return String(value);
  if (Array.isArray(value)) return `${value.length} item${value.length === 1 ? "" : "s"}`;
  if (value && typeof value === "object") return "Configured";
  return String(value);
}

/** Retry backoff and the like, as words ("exponential" → "Exponential"). */
export function enumWords(value: string): string {
  const text = value.replace(/_/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}
