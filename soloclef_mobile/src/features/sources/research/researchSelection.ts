// Which results are ticked, and what one import carries, as the web keeps it
// (the website's features/notebooks/lib/research-selection.ts).
// tests/sources-web.test.ts runs the web's own file against this one.
import type { ResearchImportItem, ResearchResult } from "../api";
import type { SelectAllState } from "../sourceSelection";

/** The server takes at most 50 results per import. docs/limits.md, "Mirrored from the server". */
export const MAX_RESEARCH_IMPORT = 50;

/** Fresh results arrive ticked, up to what one import can carry. */
export function initialSelection(results: ResearchResult[]): Set<string> {
  return new Set(results.slice(0, MAX_RESEARCH_IMPORT).map((result) => result.id));
}

export function toggleResult(selected: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(selected);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

export function resultsSelectState(results: ResearchResult[], selected: ReadonlySet<string>): SelectAllState {
  const count = results.filter((result) => selected.has(result.id)).length;
  if (count === 0) return "none";
  return count === results.length ? "all" : "some";
}

/** "Select all" ticks everything unless everything is already ticked. */
export function selectAllResults(results: ResearchResult[], state: SelectAllState): Set<string> {
  return state === "all" ? new Set() : new Set(results.map((result) => result.id));
}

/** The import body for the ticked results, in the order shown. A URL listed twice is imported once. */
export function importItemsFor(results: ResearchResult[], selected: ReadonlySet<string>): ResearchImportItem[] {
  const seen = new Set<string>();
  const items: ResearchImportItem[] = [];
  for (const result of results) {
    if (!selected.has(result.id) || seen.has(result.url)) continue;
    seen.add(result.url);
    items.push({ url: result.url, title: result.title, snippet: result.snippet, source: result.source, ...(result.paper ? { paper: result.paper } : {}) });
  }
  return items;
}

export function canImport(items: ResearchImportItem[]): boolean {
  return items.length > 0 && items.length <= MAX_RESEARCH_IMPORT;
}
