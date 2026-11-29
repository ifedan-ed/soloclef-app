// What the chat's add_sources tool answered (soloclef_assistant/addsources,
// CardPayload): the notebook the papers and pages went to, and one row per
// identity the assistant sent. The server's card is an allowlist, so these
// are the only fields it can carry.
//
// Read strictly: a result of any other shape is not this card's (an older
// server, a failed call) and the tool card falls back to the generic card,
// which shows the raw result, rather than drawing an empty list that would
// say nothing was added when something may have been.

export type AddSourcesStatus = "added" | "already_a_source" | "not_added";

export type AddSourcesItem = {
  status: AddSourcesStatus;
  /** The source's document: what a row opens. Absent for one not added. */
  documentId: number | null;
  /** The source's title; a page not read yet is titled with its address. */
  title: string | null;
  /** Still being read or indexed: the chat's search does not find it yet. */
  reading: boolean;
  /** Why it was not added, in the server's words. */
  reason: string | null;
  /** The identity the assistant sent, shown for a row with no title. */
  ref: string | null;
};

export type AddSourcesResult = { notebookId: number; items: AddSourcesItem[] };

const STATUSES: ReadonlySet<string> = new Set(["added", "already_a_source", "not_added"]);

const text = (value: unknown): string | null => (typeof value === "string" && value.trim() ? value : null);

/** The result, or null when it is not an add_sources answer. */
export function readAddSources(result: unknown): AddSourcesResult | null {
  if (typeof result !== "object" || result === null) return null;
  const r = result as { notebook_id?: unknown; items?: unknown };
  if (typeof r.notebook_id !== "number" || !Number.isInteger(r.notebook_id) || r.notebook_id <= 0 || !Array.isArray(r.items)) return null;
  const items: AddSourcesItem[] = [];
  for (const raw of r.items) {
    if (typeof raw !== "object" || raw === null) return null;
    const row = raw as Record<string, unknown>;
    if (typeof row.status !== "string" || !STATUSES.has(row.status)) return null;
    const documentId = typeof row.document_id === "number" && Number.isInteger(row.document_id) && row.document_id > 0 ? row.document_id : null;
    items.push({
      status: row.status as AddSourcesStatus,
      documentId,
      title: text(row.title),
      reading: row.reading === true,
      reason: text(row.reason),
      ref: text(row.ref),
    });
  }
  return { notebookId: r.notebook_id, items };
}

/** A row's state as one or two words (UI text minimal: no explanations). */
export function itemState(item: AddSourcesItem): string {
  if (item.status === "not_added") return item.reason ?? "Not added";
  if (item.reading) return "Reading";
  return item.status === "added" ? "Added" : "Already a source";
}

/** What a row is called: its title, else the identity sent. */
export function itemName(item: AddSourcesItem): string {
  return item.title ?? item.ref ?? "Source";
}

/** "2 sources added": the card's title, counting only what was added this time. */
export function addedTitle(result: AddSourcesResult): string {
  const added = result.items.filter((i) => i.status === "added").length;
  if (added === 0) return "No sources added";
  return added === 1 ? "1 source added" : `${added} sources added`;
}
