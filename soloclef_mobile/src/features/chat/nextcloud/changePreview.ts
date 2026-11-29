// What a Nextcloud change waiting for approval will do (a contact, an event
// or a note), as its card shows it: the web's features/nextcloud-pim
// (nextcloud-pim-card.ts and api/nextcloud-preview-api.ts) for the seven
// tools that change something (lib/chat/nextcloudCard.ts
// NEXTCLOUD_CHANGE_TOOLS). Each of them asks every time, whatever the person
// marked.
//
// The change is worked out by the server from the paused call itself and
// from Nextcloud as it is now (GET /api/v1/threads/{id}/pending-interrupts/
// preview?call_id=, soloclef_api/internal/chat/preview.go), never from the
// arguments the card holds: the arguments say what the model asked for, not
// what it will replace. How a series repeats is the server's own sentence
// (nextcloudtools/rrule_words.go: "Every Friday"), written once there for
// the website and the app alike, so nothing here phrases a rule.
//
// openapi.json leaves the answer open, so it is read through zod here and a
// shape the server changes fails in this one place.
import { z } from "zod";

import { parsedAs } from "../../../lib/api/answers";
import { backend } from "../../../lib/api/instance";
import { openEnum } from "../../../lib/api/openEnum";
import type { IconName } from "../../../ui/Icon";

const fieldChangeSchema = z.object({
  /** The field's name, in the server's words ("Starts", "Email", "Text"). */
  field: z.string(),
  before: z.string().optional(),
  after: z.string().optional(),
  /** A note's text as a line diff: kept, removed, added, or "…" for kept lines left out. */
  lines: z.array(z.object({ op: openEnum("preview.fields.lines.op", [" ", "-", "+", "…"]), text: z.string() })).optional(),
});
export type FieldChange = z.infer<typeof fieldChangeSchema>;

/** What an approved call will do (nextcloudtools.Change). */
export const changePreviewSchema = z.object({
  action: openEnum("preview.action", ["create", "update", "delete"]),
  kind: openEnum("preview.kind", ["event", "contact", "note"]),
  title: z.string(),
  /** The calendar, address book or category. */
  where: z.string().optional(),
  /** A change to a repeating event: this occurrence only, or the whole series. */
  scope: openEnum("preview.scope", ["occurrence", "series"]).optional(),
  occurrence: z.string().optional(),
  /** How the series repeats, in the server's words ("Every Friday"). */
  repeats: z.string().optional(),
  fields: z.array(fieldChangeSchema).nullable(),
  note: z.string().optional(),
});
export type ChangePreview = z.infer<typeof changePreviewSchema>;

/** The route's answer: the change, or why it cannot be made (the event was deleted meanwhile, the calendar is read-only). */
export const previewAnswerSchema = z.object({
  preview: changePreviewSchema.optional(),
  refusal: z.string().optional(),
});
export type PreviewAnswer = z.infer<typeof previewAnswerSchema>;

const ROUTE = "/api/v1/threads/{thread_id}/pending-interrupts/preview" as const;

/** What the waiting call `callId` of chat `threadId` will change. */
export function fetchChangePreview(threadId: number, callId: string): Promise<PreviewAnswer> {
  return backend.getLoose(ROUTE, { thread_id: threadId }, { call_id: callId }).then(parsedAs(`GET ${ROUTE}`, previewAnswerSchema));
}

/**
 * The scope line of a change to a repeating event, or null: the web's
 * scopeText, word for word. The model asks the person which they mean before
 * it calls (the tool refuses a repeating event without a scope), and the
 * card says what was chosen, where it cannot be missed.
 */
export function scopeText(preview: Pick<ChangePreview, "scope" | "occurrence">): string | null {
  if (preview.scope === "occurrence") return `This occurrence only: ${preview.occurrence ?? ""}`.trim();
  if (preview.scope === "series") return "Every occurrence";
  return null;
}

/** The server's refusal, worded for the model, as a sentence for the person (the web's `sentence`). */
export function refusalSentence(text: string | undefined): string | undefined {
  if (!text) return undefined;
  const capital = text.charAt(0).toUpperCase() + text.slice(1);
  return /[.!?]$/.test(capital) ? capital : `${capital}.`;
}

/**
 * How a field's old value is drawn: struck through when it is being
 * replaced, plain when the whole thing is deleted (nothing replaces it), and
 * "Removed" under it when an update empties it.
 */
export function fieldLook(change: Pick<FieldChange, "before" | "after">, action: string): { strike: boolean; removed: boolean } {
  return { strike: !!change.before && action !== "delete", removed: action === "update" && !!change.before && !change.after };
}

/** The card's icon by the tool's kind: a contact, a note, else an event. */
export function changeIcon(toolName: string): IconName {
  if (toolName.includes("contact")) return "user";
  if (toolName.includes("note")) return "stickyNote";
  return "calendar";
}
