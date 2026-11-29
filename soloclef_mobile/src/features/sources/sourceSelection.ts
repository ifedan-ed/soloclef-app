// Select all and a switch applied before the server answers, as the web does
// (the website's features/notebooks/lib/source-selection.ts).
// tests/sources-web.test.ts runs the web's own file against this one.
import type { NotebookSource } from "../../lib/api/models";

export type SelectAllState = "all" | "none" | "some";

export function selectAllState(sources: Pick<NotebookSource, "enabled">[]): SelectAllState {
  if (sources.length === 0) return "none";
  const enabled = sources.filter((source) => source.enabled).length;
  if (enabled === 0) return "none";
  return enabled === sources.length ? "all" : "some";
}

/** Tapping "Select all" selects everything unless everything is already selected. */
export function nextSelectAllValue(state: SelectAllState): boolean {
  return state !== "all";
}

export function enabledCount(sources: Pick<NotebookSource, "enabled">[]): number {
  return sources.filter((source) => source.enabled).length;
}

/** Apply a switch at once, so the checkbox never waits on the network. */
export function withToggled<S extends Pick<NotebookSource, "id" | "enabled">>(sources: S[], sourceId: number | "all", enabled: boolean): S[] {
  return sources.map((source) => (sourceId === "all" || source.id === sourceId ? { ...source, enabled } : source));
}

/** The checkbox's state for Select all: on, off, or mixed. */
export function selectAllChecked(state: SelectAllState): boolean | "mixed" {
  return state === "all" ? true : state === "some" ? "mixed" : false;
}
