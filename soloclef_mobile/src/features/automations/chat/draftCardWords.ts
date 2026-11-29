// What an automation draft's card says, and the small conversions between
// the draft's fields (lib/draftFields.ts) and the builder's schedule editor.
// Pure, so tests/automation-draft-card.test.tsx can hold the words without
// drawing the card.
import { scheduleToCron, type BuilderSchedule } from "../lib/builderSchema";
import { describeCron } from "../lib/describeCron";
import { DOCUMENT_ENTERED_FOLDER, type DraftFields } from "../lib/draftFields";
import { fromCron } from "../lib/scheduleBuilder";
import type { AutomationCreateRequest } from "../schemas";
import type { AutomationDraftStatus } from "./draftsApi";

/** A folder the draft names, as GET /automation-drafts/{id} lists them. */
export type DraftFolder = { id: number; title: string };

/** Each settled state's title and line (a pending draft is the editable card itself). */
export const DRAFT_STATUS_WORDS: Record<Exclude<AutomationDraftStatus, "pending">, { title: string; subtitle: string }> = {
  created: { title: "Automation created", subtitle: "Open it to see its runs or change it." },
  discarded: { title: "Draft discarded", subtitle: "No automation was made. Ask in the chat for a new draft." },
  superseded: { title: "Replaced by a newer draft", subtitle: "The chat drafted this automation again. Use the newer card below." },
};

/**
 * The schedule editor's state for a drafted cron: the simple picker when the
 * expression is one it can show (as the builder hydrates a saved schedule),
 * the expression itself otherwise. Never rounded to a nearby preset.
 */
export function scheduleOf(cron: string): BuilderSchedule {
  const model = fromCron(cron);
  return model ? { mode: "preset", model } : { mode: "cron", cron };
}

/** The fields with the schedule editor's current expression in the trigger; an event trigger is left as it is. */
export function withSchedule(fields: DraftFields, schedule: BuilderSchedule | null): DraftFields {
  if (fields.trigger.kind !== "schedule" || schedule === null) return fields;
  return { ...fields, trigger: { ...fields.trigger, cron: scheduleToCron(schedule) } };
}

/**
 * "When a document arrives in Papers". The server names every folder a
 * draft's trigger refers to; one it does not name has been deleted since,
 * which is said rather than shown as a bare number.
 */
export function eventWords(folderId: number, folders: readonly DraftFolder[]): string {
  const folder = folders.find((f) => f.id === folderId);
  return folder ? `When a document arrives in ${folder.title || "an untitled folder"}` : "When a document arrives in a folder that no longer exists";
}

/** One trigger in words, for a draft the card cannot edit (shown read-only). */
export function triggerSentence(trigger: AutomationCreateRequest["triggers"][number], folders: readonly DraftFolder[]): string {
  const params = trigger.params ?? {};
  if (trigger.type === "schedule" && typeof params.cron === "string") {
    return typeof params.timezone === "string" ? `${describeCron(params.cron)} · ${params.timezone}` : describeCron(params.cron);
  }
  const filter = params.filter as { folder_id?: unknown } | undefined;
  if (trigger.type === "event" && params.event_type === DOCUMENT_ENTERED_FOLDER && typeof filter?.folder_id === "number") {
    return eventWords(filter.folder_id, folders);
  }
  if (trigger.type === "event" && typeof params.event_type === "string") return `On the event ${params.event_type}`;
  return trigger.type === "manual" ? "Only when started by hand" : `A ${trigger.type} trigger`;
}
