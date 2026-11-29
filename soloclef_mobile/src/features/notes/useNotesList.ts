// The account's notes (GET /api/v1/notes), filtered by what is typed once
// typing pauses for 300 ms (the web's notes search). The last results stay
// painted while a refined search loads; offline, the saved cache answers
// (the list with no search is the one kept 7 days). One page of
// NOTES_PAGE_SIZE: the Notes tab shows the most recent, pinned first.
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { backend } from "../../lib/api/instance";
import { accountKey } from "../../lib/api/queryKeys";
import { NOTES_SEARCH_DEBOUNCE_MS, notesQuery } from "./notePlaces";

/** How many notes a page of the list holds: the web's NOTES_PAGE_SIZE. docs/limits.md, "Notes". */
export const NOTES_PAGE_SIZE = 50;

export function notesKey(accountId: string, query = "") {
  return query ? accountKey(accountId, "notes", "q", query) : accountKey(accountId, "notes");
}

/** The query that will be sent: `raw` once typing has paused (a cleared box shows every note at the next tick). */
export function useDebouncedQuery(raw: string): string {
  const [query, setQuery] = useState(() => notesQuery(raw));
  useEffect(() => {
    const next = notesQuery(raw);
    const timer = setTimeout(() => setQuery(next), next ? NOTES_SEARCH_DEBOUNCE_MS : 0);
    return () => clearTimeout(timer);
  }, [raw]);
  return query;
}

export function useNotesList(accountId: string | undefined, raw = "") {
  const query = useDebouncedQuery(raw);
  const list = useQuery({
    queryKey: notesKey(accountId ?? "-", query),
    queryFn: async () => (await backend.get("/api/v1/notes", {}, { limit: NOTES_PAGE_SIZE, ...(query ? { q: query } : {}) })).items,
    enabled: !!accountId,
    placeholderData: keepPreviousData,
  });
  return { ...list, query };
}

/** A notebook's notes, shown in its Studio with the outputs (the key refreshNotes reads again). */
export function notebookNotesKey(accountId: string, notebookId: number) {
  return accountKey(accountId, "notebook", notebookId, "notes");
}

export async function notebookNotes(notebookId: number) {
  return (await backend.get("/api/v1/notes", {}, { notebook_id: notebookId, limit: NOTES_PAGE_SIZE })).items;
}
