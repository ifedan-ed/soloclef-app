// One web search for new sources at a time (the web's useResearchSearch):
// starting another, clearing, or leaving the page aborts the one in flight,
// so its events never land late. Importing the picks and reading one page
// hand the notebook's new source list straight to the sources query. The
// picks (where to look) are remembered on the phone.
import { useMutation, useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useReducer, useRef, useState } from "react";

import { accountKey } from "../../../lib/api/queryKeys";
import { readPref, writePref } from "../../../lib/storage/prefs";
import { sourcesApi, type ResearchImportItem, type ResearchSearchRequest } from "../api";
import { type Scope, useSourceMutations } from "../sourceQueries";
import { initialSourcePicks, parseSourcePicks, type SourcePicks } from "./researchPicks";
import { idleResearch, researchReducer } from "./researchState";
import { isResearchSourceId, type PageReader, type UnavailableSources } from "./researchSources";
import { ResearchRequestError, streamResearchSearch } from "./researchStream";

/** The research box's status (Exa or Tavily unavailable; what reads a page) is kept 60 s (`60_000` ms), as on the web. docs/limits.md, "Mirrored from the server". */
export const RESEARCH_STATUS_STALE_MS = 60_000;

export function useResearchSearch(scope: Scope | null) {
  const [state, dispatch] = useReducer(researchReducer, idleResearch);
  const controllerRef = useRef<AbortController | null>(null);

  const abortInFlight = useCallback(() => {
    controllerRef.current?.abort();
    controllerRef.current = null;
  }, []);

  useEffect(() => abortInFlight, [abortInFlight]);

  const search = useCallback(
    async (request: ResearchSearchRequest) => {
      if (!scope) return;
      abortInFlight();
      const controller = new AbortController();
      controllerRef.current = controller;
      dispatch({ type: "start", request });
      try {
        await streamResearchSearch({
          path: sourcesApi.searchPath(scope.notebookId),
          request,
          signal: controller.signal,
          onEvent: (event) => {
            if (!controller.signal.aborted) dispatch({ type: "event", event });
          },
        });
        if (!controller.signal.aborted) dispatch({ type: "closed" });
      } catch (error) {
        if (controller.signal.aborted) return;
        dispatch({ type: "failed", message: error instanceof ResearchRequestError ? error.detail : error instanceof Error ? error.message : null });
      } finally {
        if (controllerRef.current === controller) controllerRef.current = null;
      }
    },
    [scope, abortInFlight],
  );

  const clear = useCallback(() => {
    abortInFlight();
    dispatch({ type: "clear" });
  }, [abortInFlight]);

  return { state, search, clear };
}

/**
 * Sources the menu greys out (no Exa or Tavily key, the account's or this
 * server's), and what reads a pasted page. `known` is false until the server
 * has answered once (or the saved copy is read): keyed sources wait for it
 * (researchSources.ts, sourceAvailability). `fresh` asks the server again
 * whenever the caller mounts (the sources sheet, each time it opens), since a
 * key added in Settings a minute ago must not still read as missing.
 */
export function useResearchStatus(scope: Scope | null, { fresh = false }: { fresh?: boolean } = {}): { unavailable: UnavailableSources; pageReader: PageReader; known: boolean } {
  const { data } = useQuery({
    queryKey: scope ? accountKey(scope.accountId, "notebook", scope.notebookId, "research-sources") : ["research-sources-none"],
    queryFn: () => sourcesApi.researchStatus(scope!.notebookId),
    enabled: !!scope,
    staleTime: RESEARCH_STATUS_STALE_MS,
    refetchOnMount: fresh ? "always" : true,
    retry: false,
  });
  const unavailable: UnavailableSources = {};
  for (const [source, reason] of Object.entries(data?.unavailable ?? {})) if (isResearchSourceId(source)) unavailable[source] = reason;
  return { unavailable, pageReader: data?.page_reader ?? "crawler", known: !!data };
}

/** Adds ticked results as sources; they come back pending and the sources list polls until they are ready. */
export function useResearchImport(scope: Scope | null) {
  const { replaceList } = useSourceMutations(scope);
  return useMutation({
    mutationFn: (items: ResearchImportItem[]) => sourcesApi.importResults(scope!.notebookId, items),
    onSuccess: replaceList,
  });
}

/** "Read a web page": one pasted URL added as a source, read in the background. */
export function useReadWebPage(scope: Scope | null) {
  const { replaceList } = useSourceMutations(scope);
  return useMutation({
    mutationFn: (url: string) => sourcesApi.readPage(scope!.notebookId, url.trim()),
    onSuccess: replaceList,
  });
}

const PICKS_PREF = "research-picks";

/** Where the research box looks, remembered on this phone (the web remembers it per browser). */
export function useRememberedPicks(): [SourcePicks, (next: SourcePicks) => void] {
  const [picks, setPicks] = useState<SourcePicks>(initialSourcePicks);
  useEffect(() => {
    let alive = true;
    readPref<unknown>(PICKS_PREF).then((stored) => {
      const parsed = parseSourcePicks(stored);
      if (alive && parsed) setPicks(parsed);
    });
    return () => {
      alive = false;
    };
  }, []);
  const update = useCallback((next: SourcePicks) => {
    setPicks(next);
    void writePref(PICKS_PREF, next);
  }, []);
  return [picks, update];
}
