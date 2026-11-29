// What the chat's Nextcloud contact, calendar and notes tools answered
// (soloclef_assistant/nextcloudtools, Card): the website's
// features/nextcloud-pim/nextcloud-pim-card.ts, rule for rule and word for
// word; tests/nextcloud-card-web.test.ts and tests/web/chat.test.ts hold it
// to the website's file. The file tools are not here: they have no card of
// their own.
//
// Read strictly, as the page reader's card is: a result of any other shape
// (a call running, waiting for approval or failed, a shape from another
// server) is not a card, and the call stays a step in the turn's trace.
//
// The server's card allowlist lets through names and times only, never an
// address, a number or a note's text, because a card is saved with the
// message and published with a shared thread; the card shows no more.
import { z } from "zod";

/** The tools that only read: a list or one item, never asked about. */
export const NEXTCLOUD_READ_TOOLS: ReadonlySet<string> = new Set([
  "search_nextcloud_contacts",
  "read_nextcloud_contact",
  "list_nextcloud_calendars",
  "list_nextcloud_events",
  "search_nextcloud_events",
  "read_nextcloud_event",
  "search_nextcloud_notes",
  "read_nextcloud_note",
]);

/** The tools that change something: each asks every time, on a card that shows the change (features/chat/nextcloud). */
export const NEXTCLOUD_CHANGE_TOOLS: ReadonlySet<string> = new Set([
  "create_nextcloud_contact",
  "update_nextcloud_contact",
  "create_nextcloud_event",
  "update_nextcloud_event",
  "delete_nextcloud_event",
  "create_nextcloud_note",
  "update_nextcloud_note",
]);

/** Every tool whose finished call is a card in the answer's body (timeline.ts isBodyTool). */
export const NEXTCLOUD_PIM_TOOLS: ReadonlySet<string> = new Set([...NEXTCLOUD_READ_TOOLS, ...NEXTCLOUD_CHANGE_TOOLS]);

const itemSchema = z.object({
  title: z.string(),
  start: z.string().optional(),
  end: z.string().optional(),
  all_day: z.boolean().optional(),
  /** The calendar, address book or category. */
  where: z.string().optional(),
});
export type NextcloudCardItem = z.infer<typeof itemSchema>;

const cardSchema = z.object({
  status: z.literal("completed"),
  kind: z.enum(["calendars", "events", "contacts", "notes", "event", "contact", "note", "change"]),
  items: z.array(itemSchema),
  more: z.boolean().optional(),
  change: z
    .object({
      done: z.enum(["created", "updated", "deleted"]),
      kind: z.enum(["event", "contact", "note"]),
      title: z.string(),
      link: z.string().optional(),
    })
    .optional(),
});
export type NextcloudCardData = z.infer<typeof cardSchema>;

// A finished call's result is one object for the life of the answer and the
// grouping asks about it on every streamed token, so its reading is kept by
// that object (as pageReader.ts).
const parsed = new WeakMap<object, NextcloudCardData | null>();

/** The card for a tool result, or null when it is not one. Never throws. */
export function parseNextcloudCard(result: unknown): NextcloudCardData | null {
  if (typeof result !== "object" || result === null || Array.isArray(result)) return null;
  const kept = parsed.get(result);
  if (kept !== undefined) return kept;
  const reading = cardSchema.safeParse(result);
  // A change card without its change is a shape from another version.
  const card = reading.success && !(reading.data.kind === "change" && !reading.data.change) ? reading.data : null;
  parsed.set(result, card);
  return card;
}

const NOUNS: Record<string, [string, string]> = {
  calendars: ["calendar", "calendars"],
  events: ["event", "events"],
  contacts: ["contact", "contacts"],
  notes: ["note", "notes"],
};

const DONE: Record<string, Record<string, string>> = {
  created: { event: "Added an event", contact: "Added a contact", note: "Wrote a note" },
  updated: { event: "Changed an event", contact: "Changed a contact", note: "Changed a note" },
  deleted: { event: "Deleted an event", contact: "Deleted a contact", note: "Deleted a note" },
};

/** The card's one line: "3 events", "No contacts", "More than 25 events", "Changed an event". */
export function nextcloudCardSummary(data: NextcloudCardData): string {
  if (data.kind === "change" && data.change) return DONE[data.change.done]?.[data.change.kind] ?? "Changed";
  if (data.kind === "event") return "Event";
  if (data.kind === "contact") return "Contact";
  if (data.kind === "note") return "Note";
  const [one, many] = NOUNS[data.kind] ?? ["item", "items"];
  const count = data.items.length;
  if (count === 0) return `No ${many}`;
  const number = data.more ? `More than ${count}` : String(count);
  return `${number} ${count === 1 && !data.more ? one : many}`;
}

/** An event's time on one line: "Tue 2027-01-12 10:00 – 10:30", "Mon 2027-01-11, all day". */
export function itemWhen(entry: NextcloudCardItem): string | null {
  if (!entry.start) return null;
  if (entry.all_day) return entry.end && entry.end !== entry.start ? `${entry.start} – ${entry.end}` : `${entry.start}, all day`;
  if (!entry.end) return entry.start;
  // The same day is written once.
  const [startDay, startTime] = splitDay(entry.start);
  const [endDay, endTime] = splitDay(entry.end);
  if (startDay && startDay === endDay) return `${startDay} ${startTime} – ${endTime}`;
  return `${entry.start} – ${entry.end}`;
}

function splitDay(text: string): [string, string] {
  const at = text.lastIndexOf(" ");
  return at > 0 ? [text.slice(0, at), text.slice(at + 1)] : ["", text];
}

/** A list that starts folded past this many rows (the website's OPEN_ROWS). docs/limits.md, "Chat". */
export const NEXTCLOUD_OPEN_ROWS = 5;
