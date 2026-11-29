// What an API key may do (soloclef_api/internal/apikeyscopes): all access,
// or read only / read and write limited to chosen tool groups. A copy of the
// website's features/api-key-scopes/lib/scopes.ts, word for word in what it
// shows, so a key reads the same on both; tests/key-scopes-web.test.ts runs
// the two side by side.
//
// The server is the judge (Scope.Check): this only keeps the sheet from
// sending a scope it would refuse, and words what the list shows.
import { plainWords } from "../../lib/api/openEnum";

export type KeyAccess = "all" | "read" | "write";

export type KeyTool = "notes_search" | "documents_read" | "pubmed" | "arxiv" | "preprints" | "documents_write";

type ToolGroup = {
  tool: KeyTool;
  label: string;
  /** Changes documents: offered only to a read-and-write key. */
  writes: boolean;
};

/** Every group, in the order the sheet lists them (the server's catalogue order). */
export const toolGroups: readonly ToolGroup[] = [
  { tool: "notes_search", label: "Notes search", writes: false },
  { tool: "documents_read", label: "List and read documents", writes: false },
  { tool: "pubmed", label: "PubMed", writes: false },
  { tool: "arxiv", label: "arXiv", writes: false },
  { tool: "preprints", label: "medRxiv and bioRxiv", writes: false },
  { tool: "documents_write", label: "Add, edit and delete documents", writes: true },
];

export const accessOptions: readonly { value: KeyAccess; label: string }[] = [
  { value: "all", label: "All access" },
  { value: "read", label: "Read only" },
  { value: "write", label: "Read and write" },
];

/** The groups a key at this level may be given: none for all access, no writing for read only. */
export function groupsFor(access: KeyAccess): readonly ToolGroup[] {
  if (access === "all") return [];
  return toolGroups.filter((group) => access === "write" || !group.writes);
}

/**
 * The scope a create sends: the chosen groups that fit the level, in the
 * sheet's order. Groups ticked under another level and no longer offered are
 * dropped rather than sent and refused, so the ticks can be kept while the
 * level changes back and forth.
 */
export function scopeToSend(access: KeyAccess, chosen: ReadonlySet<KeyTool>): { access: KeyAccess; tools: KeyTool[] } {
  const tools = groupsFor(access)
    .map((group) => group.tool)
    .filter((tool) => chosen.has(tool));
  return { access, tools };
}

/** Whether the create may be sent: a limited key needs at least one group (the server's "Choose at least one tool group"). */
export function scopeIsComplete(access: KeyAccess, chosen: ReadonlySet<KeyTool>): boolean {
  return access === "all" || scopeToSend(access, chosen).tools.length > 0;
}

/**
 * One line for the key list: "All access", or the level and its groups
 * ("Read only: PubMed, arXiv"). A level or group this build does not know
 * (the server may add one) is shown in plain words, never dropped: a key
 * must never look more limited, or wider, than it is.
 */
export function scopeSummary(access: string, tools: readonly string[]): string {
  if (access === "all") return "All access";
  const level = accessOptions.find((option) => option.value === access)?.label ?? plainWords(access);
  const names = tools.map((tool) => toolGroups.find((group) => group.tool === tool)?.label ?? plainWords(tool));
  return names.length > 0 ? `${level}: ${names.join(", ")}` : level;
}
