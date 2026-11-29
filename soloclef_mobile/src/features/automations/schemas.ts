// The automation contract as zod schemas, as the server reads a definition
// (soloclef_automations/definition/definition.go). The builder checks what it sends with these
// (the form, and Edit as JSON, with the issues shown inline); the typed
// calls (lib/api/typed.ts) check the paths and shapes at compile time.
// tests/automations-contract.test.ts holds this file against the web's.
import { z } from "zod";

import { openEnum } from "../../lib/api/openEnum";

export const automationStatus = z.enum(["active", "paused", "archived"]);
// Open (lib/api/openEnum.ts): a trigger the server adds is shown by its name, never an error.
export const triggerType = openEnum("triggers[].type", ["schedule", "manual", "event"]);
export const runStatus = z.enum(["pending", "running", "succeeded", "failed", "needs_attention", "cancelled", "timed_out"]);

export const planStep = z.object({
  step_id: z.string().min(1),
  action: z.string().min(1),
  when: z.string().nullable().optional(),
  params: z.record(z.string(), z.any()).default({}),
  output_as: z.string().nullable().optional(),
  max_retries: z.number().int().min(0).nullable().optional(),
  timeout_seconds: z.number().int().positive().nullable().optional(),
});

export const definitionTriggerSpec = z.object({
  type: z.string().min(1),
  params: z.record(z.string(), z.any()).default({}),
});

export const execution = z.object({
  timeout_seconds: z.number().int().positive().default(600),
  max_retries: z.number().int().min(0).default(2),
  retry_backoff: openEnum("execution.retry_backoff", ["exponential", "linear", "none"]).default("exponential"),
  concurrency: openEnum("execution.concurrency", ["drop_if_running", "queue", "always"]).default("drop_if_running"),
  on_failure: z.array(planStep).default([]),
  email_result: z.boolean().default(false),
});

// The backend's Metadata is extra="allow": tags typed, anything else kept.
export const metadata = z.object({ tags: z.array(z.string()).default([]) }).catchall(z.any());

export const inputs = z.object({ schema: z.record(z.string(), z.any()) });

/**
 * The automation's own model: the model proxy's name for the model its steps
 * run on (or "own:<n>", a model of one of the account's own connections).
 * Left out, each run uses the account's chat model as it is when the run
 * starts. The server refuses a name the proxy does not offer when it is
 * saved (definition.Models); there are no image or vision models per
 * automation, and no numeric ids.
 */
export const automationModels = z.object({
  chat: z.string().min(1).max(200),
});

export const automationDefinition = z.object({
  schema_version: z.string().default("1.0"),
  name: z.string().min(1).max(200),
  goal: z.string().nullable().optional(),
  inputs: inputs.nullable().optional(),
  triggers: z.array(definitionTriggerSpec).default([]),
  plan: z.array(planStep).min(1),
  execution: execution.default(execution.parse({})),
  metadata: metadata.default(metadata.parse({})),
  models: automationModels.nullable().optional(),
});

export const triggerCreateRequest = z.object({
  type: triggerType,
  params: z.record(z.string(), z.any()).default({}),
  static_inputs: z.record(z.string(), z.any()).default({}),
  enabled: z.boolean().default(true),
});

export const triggerUpdateRequest = z.object({
  enabled: z.boolean().nullable().optional(),
  params: z.record(z.string(), z.any()).nullable().optional(),
  static_inputs: z.record(z.string(), z.any()).nullable().optional(),
});

export const automationCreateRequest = z.object({ name: z.string().min(1).max(200),
  description: z.string().nullable().optional(),
  definition: automationDefinition,
  triggers: z.array(triggerCreateRequest).default([]),
});

export const automationUpdateRequest = z.object({
  name: z.string().min(1).max(200).nullable().optional(),
  description: z.string().nullable().optional(),
  status: automationStatus.nullable().optional(),
  definition: automationDefinition.nullable().optional(),
});

export type AutomationCreateRequest = z.infer<typeof automationCreateRequest>;
export type AutomationUpdateRequest = z.infer<typeof automationUpdateRequest>;
export type TriggerCreateRequest = z.infer<typeof triggerCreateRequest>;
export type TriggerUpdateRequest = z.infer<typeof triggerUpdateRequest>;

/** Each issue as "path: message", the way the web lists them under a JSON editor. */
export function zodIssueList(error: z.ZodError): string[] {
  return error.issues.map((issue) => `${issue.path.map(String).join(".") || "(root)"}: ${issue.message}`);
}
