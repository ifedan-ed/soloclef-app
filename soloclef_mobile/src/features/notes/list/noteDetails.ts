// What a row of the Notes tab says under its title, as the website's note
// rows say it: where the note is filed (unless the group heading above
// already names the notebook), what made it, the notebooks whose chat reads
// it, and when it was last edited.
import { relativeTime as phoneRelativeTime } from "../../../lib/studio/relativeTime";
import type { NoteGroup, NoteSummary } from "./noteGroups";

export type NoteDetail = { key: "where" | "made" | "source" | "when"; text: string; italic?: boolean };

export function madeBy(note: Pick<NoteSummary, "origin">): string {
  if (note.origin === "automation") return "By an automation";
  if (note.origin === "chat") return "From a chat";
  return "Written by hand";
}

/**
 * "3 days ago" / "now", coarse, never in the future (the web's relativeTime),
 * through lib/studio/relativeTime: the iPhone build's Hermes has no
 * Intl.RelativeTimeFormat (on the simulator, 2026-10-10, `new` on it threw and
 * took down a notebook's Studio, and with it the Notes tab's rows), so where
 * it is missing the words are plain English.
 */
export function relativeTime(iso: string, now: Date = new Date(), locale = "en"): string {
  if (!Number.isFinite(now.getTime() - new Date(iso).getTime())) return "";
  return phoneRelativeTime(iso, now, locale);
}

export function noteDetails(note: NoteSummary, groupedBy?: NoteGroup["kind"], now: Date = new Date()): NoteDetail[] {
  const details: NoteDetail[] = [];
  if (groupedBy !== "notebook" && groupedBy !== "unfiled") {
    details.push(
      note.notebook
        ? { key: "where", text: `${note.notebook.icon ? `${note.notebook.icon} ` : ""}${note.notebook.title}` }
        : { key: "where", text: "Not in a notebook", italic: true },
    );
  }
  details.push({ key: "made", text: madeBy(note) });
  const readBy = note.sources.map((nb) => nb.title).join(", ");
  if (readBy) details.push({ key: "source", text: `Source in ${readBy}` });
  details.push({ key: "when", text: relativeTime(note.updated_at, now) });
  return details;
}
