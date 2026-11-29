// The builder's own form and the mappers to and from the backend contract
// (schemas.ts), after the web's lib/automations/builder-schema.ts, with the
// timezone list bundled (timezones.ts) and ids made without crypto.
//
// The form shows a subset of a definition: a name, agent tasks, one schedule,
// a few execution knobs, the models. Anything richer (an inputs schema,
// `when` on a step, on_failure steps, several or non-schedule triggers,
// custom metadata) can't be shown, so on edit it is noticed and the person is
// sent to Edit as JSON rather than losing data. `goal` alone is carried
// through unseen, so a drafter-made automation stays form-editable.
import { z } from "zod";

import { isKnown } from "../../../lib/api/openEnum";
import type { Automation } from "../model";
import { execution as executionContract, type AutomationCreateRequest, type AutomationUpdateRequest, type TriggerCreateRequest } from "../schemas";
import type { Mention } from "./mentions";
import { DEFAULT_SCHEDULE, fromCron, toCron, type ScheduleModel } from "./scheduleBuilder";
import { isKnownTimezone } from "./timezones";

const EXECUTION_DEFAULTS = executionContract.parse({});
// The contract's own defaults, which are values the form lists (the contract's enums are open: lib/api/openEnum.ts).
const DEFAULT_BACKOFF = EXECUTION_DEFAULTS.retry_backoff as "exponential";
const DEFAULT_CONCURRENCY = EXECUTION_DEFAULTS.concurrency as "drop_if_running";

/** The server lowers a longer run cap to this: 86 400 s (24 hours). docs/limits.md, "Mirrored from the server" (Automations). */
export const TIMEOUT_MAX_SECONDS = 86_400;
/** Retries a task or a run may ask for, the web's cap. docs/limits.md. */
export const RETRIES_MAX = 10;
/** The name's length, the server's. docs/limits.md. */
export const NAME_MAX = 200;
/** The description's length, the web's cap. docs/limits.md. */
export const DESCRIPTION_MAX = 2000;

export const builderTaskSchema = z.object({
  /** For React keys across reorders; never sent. */
  id: z.string(),
  query: z.string().trim().min(1, "Describe what the agent should do"),
  mentions: z.array(z.custom<Mention>()),
  maxRetries: z.number().int().min(0).max(RETRIES_MAX).nullable(),
  timeoutSeconds: z.number().int().positive().max(TIMEOUT_MAX_SECONDS).nullable(),
  /** What the task may read: the account's documents, or the web too, or the web only (`retrieval_scope`). */
  scope: z.enum(["documents", "all", "web"]),
  /** Answer only from this notebook's sources (`notebook_id`); null for any. */
  notebookId: z.number().int().positive().nullable(),
  /** Save the task's final output as a note there (`save_to_notebook_id`); null for not saved. */
  saveToNotebookId: z.number().int().positive().nullable(),
});
export type BuilderTask = z.infer<typeof builderTaskSchema>;
export type TaskScope = BuilderTask["scope"];

export const builderScheduleSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("preset"), model: z.custom<ScheduleModel>() }),
  z.object({ mode: z.literal("cron"), cron: z.string().trim().min(1, "Enter a schedule expression") }),
]);
export type BuilderSchedule = z.infer<typeof builderScheduleSchema>;

export const builderExecutionSchema = z.object({
  timeoutSeconds: z.number().int().positive().max(TIMEOUT_MAX_SECONDS),
  maxRetries: z.number().int().min(0).max(RETRIES_MAX),
  retryBackoff: z.enum(["exponential", "linear", "none"]),
  concurrency: z.enum(["drop_if_running", "queue", "always"]),
  emailResult: z.boolean(),
});
export type BuilderExecution = z.infer<typeof builderExecutionSchema>;

/**
 * The automation's model: a model's name from the account's chat-model menu,
 * or null for none of its own, when each run uses the account's chat model
 * as it is at the run's start. Nothing is resolved to a default here: null
 * goes to the server as no `models` at all, so a later change of the
 * account's model reaches the automation too.
 */
export const builderModelsSchema = z.object({
  chat: z.string().nullable(),
});
export type BuilderModels = z.infer<typeof builderModelsSchema>;

export const builderFormSchema = z.object({
  name: z.string().trim().min(1, "Give your automation a name").max(NAME_MAX),
  description: z.string().trim().max(DESCRIPTION_MAX).nullable(),
  tasks: z.array(builderTaskSchema).min(1, "Add at least one task"),
  unattended: z.boolean(),
  schedule: builderScheduleSchema.nullable(),
  timezone: z.string().min(1),
  execution: builderExecutionSchema,
  tags: z.array(z.string()),
  /** Carried through from an edited definition, never shown. */
  goal: z.string().nullable(),
  models: builderModelsSchema,
});
export type BuilderForm = z.infer<typeof builderFormSchema>;

export function getDefaultTimezone(): string {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return zone && isKnownTimezone(zone) ? zone : "UTC";
  } catch {
    return "UTC";
  }
}

let ids = 0;
function newId(): string {
  ids += 1;
  return `task_${Date.now().toString(36)}_${ids}`;
}

export function emptyTask(): BuilderTask {
  return { id: newId(), query: "", mentions: [], maxRetries: null, timeoutSeconds: null, scope: "documents", notebookId: null, saveToNotebookId: null };
}

export function createEmptyForm(): BuilderForm {
  return {
    name: "",
    description: null,
    tasks: [emptyTask()],
    unattended: true,
    schedule: { mode: "preset", model: { ...DEFAULT_SCHEDULE } },
    timezone: getDefaultTimezone(),
    execution: {
      timeoutSeconds: EXECUTION_DEFAULTS.timeout_seconds,
      maxRetries: EXECUTION_DEFAULTS.max_retries,
      retryBackoff: DEFAULT_BACKOFF,
      concurrency: DEFAULT_CONCURRENCY,
      emailResult: EXECUTION_DEFAULTS.email_result,
    },
    tags: [],
    goal: null,
    models: { chat: null },
  };
}

/** The cron a schedule resolves to, preset or raw. */
export function scheduleToCron(schedule: BuilderSchedule): string {
  return schedule.mode === "preset" ? toCron(schedule.model) : schedule.cron.trim();
}

// ---- Form to contract ------------------------------------------------------

/**
 * A task's mentions as the `agent_task` params the backend reads (the same
 * names the chat's new_chat request uses). Documents and folders go in
 * `mentioned_documents` (so the run can resolve titles); connectors only in
 * `mentioned_connectors` / `mentioned_connector_ids`.
 */
function mentionParams(mentions: Mention[]): Record<string, unknown> {
  if (mentions.length === 0) return {};
  const documentIds: number[] = [];
  const folderIds: number[] = [];
  const connectorIds: number[] = [];
  const documents: Mention[] = [];
  const connectors: Mention[] = [];
  for (const mention of mentions) {
    if (mention.kind === "folder") {
      folderIds.push(mention.id);
      documents.push(mention);
    } else if (mention.kind === "connector") {
      connectorIds.push(mention.id);
      connectors.push(mention);
    } else {
      documentIds.push(mention.id);
      documents.push(mention);
    }
  }
  const out: Record<string, unknown> = {};
  if (documents.length > 0) out.mentioned_documents = documents;
  if (documentIds.length > 0) out.mentioned_document_ids = documentIds;
  if (folderIds.length > 0) out.mentioned_folder_ids = folderIds;
  if (connectorIds.length > 0) {
    out.mentioned_connector_ids = connectorIds;
    out.mentioned_connectors = connectors;
  }
  return out;
}

function buildPlan(form: BuilderForm) {
  return form.tasks.map((task, index) => {
    const step: Record<string, unknown> = {
      step_id: `step_${index + 1}`,
      action: "agent_task",
      params: {
        query: task.query.trim(),
        auto_approve_all: form.unattended,
        ...mentionParams(task.mentions),
        ...(task.scope !== "documents" ? { retrieval_scope: task.scope } : {}),
        ...(task.notebookId !== null ? { notebook_id: task.notebookId } : {}),
        ...(task.saveToNotebookId !== null ? { save_to_notebook_id: task.saveToNotebookId } : {}),
      },
    };
    if (task.maxRetries !== null) step.max_retries = task.maxRetries;
    if (task.timeoutSeconds !== null) step.timeout_seconds = task.timeoutSeconds;
    return step;
  });
}

function buildDefinition(form: BuilderForm): AutomationCreateRequest["definition"] {
  return {
    schema_version: "1.0",
    name: form.name.trim(),
    goal: form.goal,
    // Triggers go on the create request, not in the definition.
    triggers: [],
    plan: buildPlan(form) as AutomationCreateRequest["definition"]["plan"],
    execution: {
      timeout_seconds: form.execution.timeoutSeconds,
      max_retries: form.execution.maxRetries,
      retry_backoff: form.execution.retryBackoff,
      concurrency: form.execution.concurrency,
      on_failure: [],
      email_result: form.execution.emailResult,
    },
    metadata: { tags: form.tags },
    // Only a model of its own; with none, the run's start reads the account's chat model.
    ...(form.models.chat ? { models: { chat: form.models.chat } } : {}),
  };
}

/** The schedule trigger the form asks for, or null. */
export function buildScheduleTrigger(form: BuilderForm): TriggerCreateRequest | null {
  if (!form.schedule) return null;
  return { type: "schedule", params: { cron: scheduleToCron(form.schedule), timezone: form.timezone }, static_inputs: {}, enabled: true };
}

export function buildCreatePayload(form: BuilderForm): AutomationCreateRequest {
  const trigger = buildScheduleTrigger(form);
  return { name: form.name.trim(),
    description: form.description?.trim() ? form.description.trim() : null,
    definition: buildDefinition(form),
    triggers: trigger ? [trigger] : [],
  };
}

export function buildUpdatePayload(form: BuilderForm): AutomationUpdateRequest {
  return { name: form.name.trim(), description: form.description?.trim() ? form.description.trim() : null, definition: buildDefinition(form) };
}

// ---- Contract to form (editing, with a safe fallback) -----------------------

export type HydrateResult = { formable: true; form: BuilderForm } | { formable: false; reason: string };

/** A trigger as the hydrator sees it: a saved one or a create request both fit. */
export interface HydratableTrigger {
  type: string;
  params: Record<string, unknown>;
}

const BACKOFF_VALUES = ["exponential", "linear", "none"] as const;
const CONCURRENCY_VALUES = ["drop_if_running", "queue", "always"] as const;

const asRecord = (value: unknown): Record<string, unknown> => (value && typeof value === "object" ? (value as Record<string, unknown>) : {});

/** A stored `mentioned_documents` entry as a chip, when it carries enough. */
function coerceMention(raw: unknown): Mention | null {
  const o = asRecord(raw);
  if (typeof o.id !== "number" || typeof o.title !== "string") return null;
  if (o.kind === "folder") return { id: o.id, title: o.title, kind: "folder" };
  if (o.kind === "connector") {
    if (typeof o.connector_type !== "string" || typeof o.account_name !== "string") return null;
    return { id: o.id, title: o.title, kind: "connector", connector_type: o.connector_type, account_name: o.account_name };
  }
  return { id: o.id, title: o.title, kind: "doc", document_type: typeof o.document_type === "string" ? o.document_type : "UNKNOWN" };
}

/**
 * A task's chips from its step params. Null when the step names mention ids
 * without usable chip metadata (hand-edited JSON): the caller falls back to
 * JSON mode rather than dropping those ids on save.
 */
function mentionsFromParams(params: Record<string, unknown>): Mention[] | null {
  const mentions: Mention[] = [];
  for (const raw of Array.isArray(params.mentioned_documents) ? params.mentioned_documents : []) {
    const mention = coerceMention(raw);
    if (mention && mention.kind !== "connector") mentions.push(mention);
  }
  for (const raw of Array.isArray(params.mentioned_connectors) ? params.mentioned_connectors : []) {
    const mention = coerceMention(raw);
    if (mention && mention.kind === "connector") mentions.push(mention);
  }
  const have = {
    doc: new Set(mentions.filter((m) => m.kind === "doc").map((m) => m.id)),
    folder: new Set(mentions.filter((m) => m.kind === "folder").map((m) => m.id)),
    connector: new Set(mentions.filter((m) => m.kind === "connector").map((m) => m.id)),
  };
  const checks: [unknown, Set<number>][] = [
    [params.mentioned_document_ids, have.doc],
    [params.mentioned_folder_ids, have.folder],
    [params.mentioned_connector_ids, have.connector],
  ];
  for (const [arr, known] of checks) {
    if (!Array.isArray(arr)) continue;
    for (const id of arr) if (typeof id === "number" && !known.has(id)) return null;
  }
  return mentions;
}

/**
 * A definition and its triggers as the form, or why they can't be (the
 * caller opens Edit as JSON instead). The definition is read defensively, so
 * a half-edited JSON tree still comes back into the form; completeness is
 * the form's own validation at submit.
 */
export function hydrateForm(name: string, description: string | null, def: unknown, triggers: HydratableTrigger[]): HydrateResult {
  const d = asRecord(def);
  if (d.inputs) return { formable: false, reason: "uses an inputs schema" };
  const exec = asRecord(d.execution);
  if ((Array.isArray(exec.on_failure) ? exec.on_failure : []).length > 0) return { formable: false, reason: "has on-failure steps" };
  const meta = asRecord(d.metadata);
  if (Object.keys(meta).some((key) => key !== "tags")) return { formable: false, reason: "has custom metadata" };

  const plan = Array.isArray(d.plan) ? d.plan : [];
  const tasks: BuilderTask[] = [];
  let unattended = true;
  for (const rawStep of plan) {
    const step = asRecord(rawStep);
    if (step.action !== "agent_task") return { formable: false, reason: `uses the "${String(step.action)}" action` };
    if (step.when) return { formable: false, reason: "uses conditional steps" };
    const params = asRecord(step.params);
    if (params.auto_approve_all === false) unattended = false;
    const mentions = mentionsFromParams(params);
    if (mentions === null) return { formable: false, reason: "references mentions without metadata" };
    tasks.push({
      id: newId(),
      query: typeof params.query === "string" ? params.query : "",
      mentions,
      maxRetries: typeof step.max_retries === "number" ? step.max_retries : null,
      timeoutSeconds: typeof step.timeout_seconds === "number" ? step.timeout_seconds : null,
      scope: params.retrieval_scope === "web" || params.retrieval_scope === "all" ? params.retrieval_scope : "documents",
      notebookId: typeof params.notebook_id === "number" && params.notebook_id > 0 ? params.notebook_id : null,
      saveToNotebookId: typeof params.save_to_notebook_id === "number" && params.save_to_notebook_id > 0 ? params.save_to_notebook_id : null,
    });
  }
  if (tasks.length === 0) return { formable: false, reason: "has no steps" };

  if (triggers.length > 1) return { formable: false, reason: "has multiple triggers" };
  const trigger = triggers[0];
  let schedule: BuilderSchedule | null = null;
  let timezone = getDefaultTimezone();
  if (trigger) {
    if (trigger.type !== "schedule") return { formable: false, reason: `has a "${trigger.type}" trigger` };
    const cron = typeof trigger.params?.cron === "string" ? trigger.params.cron : "";
    timezone = typeof trigger.params?.timezone === "string" ? trigger.params.timezone : timezone;
    const model = fromCron(cron);
    schedule = model ? { mode: "preset", model } : { mode: "cron", cron };
  }

  // A setting the form has no choice for (the server added one) is not quietly replaced by the default on the
  // next save: such an automation is shown, not edited in the form, as one with an unusual trigger is.
  if (exec.retry_backoff !== undefined && !isKnown(BACKOFF_VALUES, String(exec.retry_backoff))) return { formable: false, reason: "has a retry setting this version does not know" };
  if (exec.concurrency !== undefined && !isKnown(CONCURRENCY_VALUES, String(exec.concurrency))) return { formable: false, reason: "has a running-again setting this version does not know" };
  const backoff = typeof exec.retry_backoff === "string" ? exec.retry_backoff : undefined;
  const running = typeof exec.concurrency === "string" ? exec.concurrency : undefined;
  // Absent: the contract's default, as the server applies it.
  const retryBackoff: BuilderExecution["retryBackoff"] = isKnown(BACKOFF_VALUES, backoff) ? backoff : DEFAULT_BACKOFF;
  const concurrency: BuilderExecution["concurrency"] = isKnown(CONCURRENCY_VALUES, running) ? running : DEFAULT_CONCURRENCY;
  const tags = Array.isArray(meta.tags) ? meta.tags.filter((tag): tag is string => typeof tag === "string") : [];

  return {
    formable: true,
    form: {
      name,
      description: description ?? null,
      tasks,
      unattended,
      schedule,
      timezone,
      execution: {
        timeoutSeconds: typeof exec.timeout_seconds === "number" ? exec.timeout_seconds : EXECUTION_DEFAULTS.timeout_seconds,
        maxRetries: typeof exec.max_retries === "number" ? exec.max_retries : EXECUTION_DEFAULTS.max_retries,
        retryBackoff,
        concurrency,
        emailResult: typeof exec.email_result === "boolean" ? exec.email_result : false,
      },
      tags,
      goal: typeof d.goal === "string" ? d.goal : null,
      models: modelsFromDefinition(d.models),
    },
  };
}

/** A saved `definition.models` as the form's choice: its chat model's name, or none. */
function modelsFromDefinition(raw: unknown): BuilderModels {
  const chat = asRecord(raw).chat;
  return { chat: typeof chat === "string" && chat ? chat : null };
}

export function formFromAutomation(automation: Automation): HydrateResult {
  return hydrateForm(automation.name, automation.description ?? null, automation.definition, (automation.triggers ?? []) as HydratableTrigger[]);
}

/** The errors of a form, by field: "name", "tasks", "tasks.0.query", "schedule", "description". */
export function validateBuilderForm(form: BuilderForm): Record<string, string> {
  const result = builderFormSchema.safeParse(form);
  const out: Record<string, string> = {};
  if (!result.success) {
    for (const issue of result.error.issues) {
      const path = issue.path;
      let key: string;
      if (path[0] === "tasks" && typeof path[1] === "number") key = `tasks.${path[1]}.query`;
      else if (path[0] === "schedule") key = "schedule";
      else key = String(path[0] ?? "_root");
      if (!out[key]) out[key] = issue.message;
    }
  }
  // The schedule model's fields aren't checked by the schema.
  if (form.schedule?.mode === "preset") {
    if (form.schedule.model.frequency === "weekly" && form.schedule.model.daysOfWeek.length === 0) out.schedule = "Pick at least one day for the weekly schedule";
  } else if (form.schedule?.mode === "cron" && !form.schedule.cron.trim()) {
    out.schedule = "Enter a schedule expression";
  }
  return out;
}
