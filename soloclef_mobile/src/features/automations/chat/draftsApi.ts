// The calls an automation draft's card makes, and the shapes it reads. The
// chat's `create_automation` tool stores what it drafted on the server and
// its card output carries only the draft's id ({status: "drafted",
// draft_id}); the card fetches the draft as its owner and acts on it through
// routes, never through anything the model said about it (the mail draft
// card's pattern, features/mailDrafts).
//
// The three draft routes are in openapi.json (AutomationDraftRead), but their
// answers are read through the zod schema here rather than the generated
// type: the card must keep the drafted request exactly as the server sent
// it, and the schema says which fields it may rely on. Create is the typed
// POST /api/v1/automations with the draft's id added, which the server marks
// the draft created with, in the same transaction.
import { z } from "zod";

import { openEnum } from "../../../lib/api/openEnum";

import { parsedAs } from "../../../lib/api/answers";
import { api, backend } from "../../../lib/api/instance";
import { route } from "../../../lib/api/typed";
import type { Automation } from "../model";
import type { AutomationCreateRequest } from "../schemas";

// Open (lib/api/openEnum.ts): a status the server adds is drawn as plain words, never an error.
export const automationDraftStatus = openEnum("status", ["pending", "created", "discarded", "superseded"]);
export type AutomationDraftStatus = z.infer<typeof automationDraftStatus>;

/**
 * The drafted request, checked only for the shape the card reads (a name, a
 * definition with a plan, a list of triggers) and otherwise kept exactly as
 * the server sent it. Parsing it with the builder's full schema
 * (schemas.ts) would fill in defaults and drop any key that schema does not
 * know, and the card promises to send back what it did not touch unchanged.
 */
const draftedRequest = z.custom<AutomationCreateRequest>((value) => {
  const v = value as { name?: unknown; definition?: { plan?: unknown }; triggers?: unknown } | null;
  return !!v && typeof v === "object" && typeof v.name === "string" && !!v.definition && typeof v.definition === "object" && Array.isArray(v.definition.plan) && Array.isArray(v.triggers);
}, "Not an automation request");

export const automationDraftViewSchema = z.object({
  id: z.string().min(1),
  status: automationDraftStatus,
  request: draftedRequest,
  /** The automation Create made from it; set once the status is "created". */
  automation_id: z.number().int().positive().nullable(),
  /** The newer draft the chat made in its place; set once the status is "superseded". */
  replaced_by: z.string().nullable(),
  /**
   * What Create saved, as it now is: the person may have changed any field on
   * the card first, so a created card shows this and never the request as
   * drafted. Null until created, and after the automation was deleted.
   */
  automation: z
    .object({
      name: z.string(),
      triggers: z.array(z.object({ type: z.string(), params: z.record(z.string(), z.unknown()) })),
    })
    .nullable(),
  /** Every folder the draft's (or its automation's) trigger refers to, by its title, for the card's words. */
  folders: z.array(z.object({ id: z.number().int(), title: z.string() })),
  created_at: z.string(),
  /**
   * Names the request as stored. The card keeps the person's edits on the
   * draft, each over the version it showed, so the chat's revision starts
   * from them. Optional: a server without it keeps no edits, and the card
   * then sends them with Create only.
   */
  version: z.string().optional(),
});
export type AutomationDraftView = z.infer<typeof automationDraftViewSchema>;

/** The tool's card output when it drafted one: exactly {status: "drafted", draft_id}. Anything else (a failed call) is not a draft. */
export function draftedId(result: unknown): string | null {
  if (!result || typeof result !== "object" || Array.isArray(result)) return null;
  const r = result as Record<string, unknown>;
  return r.status === "drafted" && typeof r.draft_id === "string" && r.draft_id.length > 0 ? r.draft_id : null;
}

export const automationDraftsApi = {
  /** The draft as its owner sees it; 404 for a missing draft or another account's. */
  get: (draftId: string) => api.request(route("/api/v1/automation-drafts/{draft_id}", { draft_id: draftId }), { method: "GET" }).then(parsedAs("GET /api/v1/automation-drafts/{draft_id}", automationDraftViewSchema)),
  /**
   * Keeps the card's edit on the draft, over the version the card showed: 409
   * (draft_edit_conflict) when the draft has moved on, 410 when it is no
   * longer waiting, 422 for what Create would refuse.
   */
  save: (draftId: string, version: string, request: AutomationCreateRequest) =>
    api
      .request(route("/api/v1/automation-drafts/{draft_id}", { draft_id: draftId }), { method: "PUT", body: { version, request } })
      .then(parsedAs("PUT /api/v1/automation-drafts/{draft_id}", automationDraftViewSchema)),
  /** Marks a pending draft discarded; 409 with the server's sentence when it is no longer pending. */
  discard: (draftId: string) => api.request(route("/api/v1/automation-drafts/{draft_id}/discard", { draft_id: draftId }), { method: "POST" }).then(parsedAs("POST /api/v1/automation-drafts/{draft_id}/discard", automationDraftViewSchema)),
  /**
   * Creates the automation from the person's edited request and marks the
   * draft created with it (atomically on the server: a second Create is
   * refused with 409). 422 carries the server's sentence for anything invalid.
   */
  create: (request: AutomationCreateRequest, draftId: string): Promise<Automation> => {
    return backend.post("/api/v1/automations", {}, { ...request, draft_id: draftId });
  },
};
