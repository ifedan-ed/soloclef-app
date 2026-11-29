// The automations calls (plan §2.6), typed from openapi.json (lib/api/
// typed.ts): the list, one automation, its runs and one run, Cancel, the
// triggers, model eligibility, and what the builder needs (documents and
// folders and connectors for @mentions). The models are the account's chat
// menu (features/chat/chatQueries.ts useChatModel).
import { backend } from "../../lib/api/instance";
import type { AutomationCreate, AutomationUpdate, TriggerCreate, TriggerUpdate } from "./model";

/** The server's largest page of automations (`limit` ≤ 200): one read shows them all. docs/limits.md, "Mirrored from the server" (Automations). */
export const AUTOMATIONS_PAGE = 200;
/** The server's largest page of runs; the page shows the newest RUNS_SHOWN. docs/limits.md. */
export const RUNS_PAGE = 200;
/** How many documents a mention search asks for at a time. docs/limits.md. */
export const MENTION_PAGE_SIZE = 20;

export const automationCalls = {
  list: () => backend.get("/api/v1/automations", {}, { limit: AUTOMATIONS_PAGE, offset: 0 }),
  get: (automationId: number) => backend.get("/api/v1/automations/{automation_id}", { automation_id: automationId }),
  create: (body: AutomationCreate) => backend.post("/api/v1/automations", {}, body),
  update: (automationId: number, body: AutomationUpdate) => backend.patch("/api/v1/automations/{automation_id}", { automation_id: automationId }, body),
  remove: (automationId: number) => backend.delete("/api/v1/automations/{automation_id}", { automation_id: automationId }),
  modelEligibility: () => backend.get("/api/v1/automations/model-eligibility"),

  runs: (automationId: number) => backend.get("/api/v1/automations/{automation_id}/runs", { automation_id: automationId }, { limit: RUNS_PAGE, offset: 0 }),
  run: (automationId: number, runId: number) => backend.get("/api/v1/automations/{automation_id}/runs/{run_id}", { automation_id: automationId, run_id: runId }),
  /** Cancels a run waiting or running; 409 ("This run already finished.") otherwise. */
  cancelRun: (automationId: number, runId: number) => backend.post("/api/v1/automations/{automation_id}/runs/{run_id}/cancel", { automation_id: automationId, run_id: runId }),

  addTrigger: (automationId: number, body: TriggerCreate) => backend.post("/api/v1/automations/{automation_id}/triggers", { automation_id: automationId }, body),
  updateTrigger: (automationId: number, triggerId: number, body: TriggerUpdate) =>
    backend.patch("/api/v1/automations/{automation_id}/triggers/{trigger_id}", { automation_id: automationId, trigger_id: triggerId }, body),
  removeTrigger: (automationId: number, triggerId: number) =>
    backend.delete("/api/v1/automations/{automation_id}/triggers/{trigger_id}", { automation_id: automationId, trigger_id: triggerId }),

  // The builder's lists.
  documentTitles: (title: string) =>
    backend.get("/api/v1/documents/search/titles", {}, { title: title || undefined, page: 1, page_size: MENTION_PAGE_SIZE }),
  folders: () => backend.get("/api/v1/folders"),
  connectors: () => backend.get("/api/v1/search-source-connectors"),
};
