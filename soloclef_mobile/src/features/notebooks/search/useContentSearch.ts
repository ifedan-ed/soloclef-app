// "Found inside notebooks" (the web's use-content-search.ts): titles filter
// at once on the phone; this asks the server for passages once typing has
// paused for CONTENT_SEARCH_DEBOUNCE_MS. Earlier results stay on screen
// while the next ones load, so the list never blanks.
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { calls } from "../../../lib/api/instance";
import type { SearchNotebookHit } from "../../../lib/api/models";
import { accountKey } from "../../../lib/api/queryKeys";
import { CONTENT_SEARCH_DEBOUNCE_MS, CONTENT_SEARCH_NOTEBOOKS, contentSearchQuery } from "./contentSearch";

/** `value`, as it was `delay` ms ago (PedsHub's useDebouncedValue). */
export function useDebouncedValue<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

export type ContentSearch = {
  /** Something long enough is typed. */
  active: boolean;
  /** The query as typed now, cleaned. */
  query: string;
  hits: SearchNotebookHit[];
  /** Typing has paused and the server is still answering, or the answer is for an older query. */
  pending: boolean;
  /** The hits answer what is typed now. */
  settled: boolean;
  /** The server refused or could not be reached, and nothing older is on screen. */
  failed: boolean;
};

export function useContentSearch(accountId: string | undefined, rawQuery: string): ContentSearch {
  const current = contentSearchQuery(rawQuery);
  const sent = useDebouncedValue(current, CONTENT_SEARCH_DEBOUNCE_MS);
  const query = useQuery({
    queryKey: accountKey(accountId ?? "-", "notebooks-search", sent),
    queryFn: () => calls.searchNotebooks(sent, CONTENT_SEARCH_NOTEBOOKS),
    enabled: !!accountId && sent !== "",
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    retry: 1,
    // What was searched for is not kept on the phone: it is quick to ask again.
    meta: { noPersist: true },
  });
  const active = current !== "";
  const settled = active && sent === current && !!query.data && !query.isPlaceholderData;
  return {
    active,
    query: current,
    hits: active ? (query.data?.notebooks ?? []) : [],
    pending: active && (sent !== current || query.isFetching),
    settled,
    failed: active && sent === current && query.isError && !query.data,
  };
}
