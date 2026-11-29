// A notebook's own data: the notebook (read again every 3 s for 45 s while
// it is naming itself, and every 5 s while the server says a name is
// seconds away: autoTitle.ts), its sources (every 5 s while one is
// indexing), its Studio outputs (every 4 s while one is being made), its
// chat threads and its notes (shown in its Studio). The web's own rates (plan §3.3). Polling
// runs only while the notebook is the screen in front and the app is active
// (lib/net/focus.ts wires the app's state into React Query).
//
// The change stream (lib/live/, docs/live.md): while it is connected, none
// of these polls run; its notices make the notebook, its sources and its
// outputs stale when the server changes them, and the screen reads them
// again. While it is not connected (offline, reconnecting), the polls above
// run at the web's rates, as they always have: the phone's documented
// behaviour for a dropped stream, not a hidden fallback.
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";

import { ApiError } from "../../../lib/api/errors";
import { calls } from "../../../lib/api/instance";
import { notebookNotes, notebookNotesKey } from "../../notes/useNotesList";
import type { Notebook, NotebookSource, StudioOutput } from "../../../lib/api/models";
import { accountKey } from "../../../lib/api/queryKeys";
import { useStreamLive } from "../../../lib/live/current";
import { notebookRefetchInterval, readySourceCount, useTitleWatch, watchTitle, withNotebookName } from "../autoTitle";
import { isInFlight } from "../working/fromOutputs";

/** docs/limits.md, "Polling". */
export const SOURCES_POLL_MS = 5000;
export const OUTPUTS_POLL_MS = 4000;

export const isIndexing = (s: Pick<NotebookSource, "status">) => s.status === "pending" || s.status === "processing";

export type Scope = { accountId: string | undefined; notebookId: number; focused: boolean };

export const ready = (s: Scope): s is Scope & { accountId: string } => !!s.accountId && Number.isFinite(s.notebookId);

export const notebookKey = (s: Scope, ...rest: (string | number)[]) => accountKey(s.accountId ?? "-", "notebook", s.notebookId, ...rest);

/** The server says the notebook is not there for this person (deleted, or access taken away): asking again will not change that. */
export function isGone(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 404 || error.status === 403);
}

export function useNotebook(scope: Scope) {
  const watch = useTitleWatch(scope.notebookId);
  // With the stream, the automatic name arrives as a `notebooks` notice: no watch polls.
  const streamLive = useStreamLive();
  return useQuery({
    queryKey: notebookKey(scope),
    queryFn: () => calls.notebook(scope.notebookId),
    enabled: ready(scope),
    // One more try for a dropped connection (the app's default), none for a notebook that is gone.
    retry: (count, error) => !isGone(error) && count < 1,
    refetchInterval: (q) => (scope.focused && !streamLive ? notebookRefetchInterval(q.state.data as Notebook | undefined, watch) : false),
  });
}

/** Whether to read the sources list again now: the stream not connected, in front, and one still indexing. */
export function sourcesPollMs(focused: boolean, streamLive: boolean, sources: readonly NotebookSource[] | undefined): number | false {
  return focused && !streamLive && !!sources?.some(isIndexing) ? SOURCES_POLL_MS : false;
}

/** Whether to read the outputs again now: the stream not connected, in front, and one being made. */
export function outputsPollMs(focused: boolean, streamLive: boolean, outputs: readonly Pick<StudioOutput, "status">[] | undefined): number | false {
  return focused && !streamLive && !!outputs?.some((o) => isInFlight(o.status)) ? OUTPUTS_POLL_MS : false;
}

/**
 * The notebook's sources. A source finishing indexing sends a `documents`
 * notice, which makes this list and the notebook (its counts, the name it may
 * give itself) stale together (lib/live/invalidation.ts).
 */
export function useSources(scope: Scope) {
  const streamLive = useStreamLive();
  return useQuery({
    queryKey: notebookKey(scope, "sources"),
    queryFn: () => calls.sources(scope.notebookId),
    enabled: ready(scope),
    refetchInterval: (q) => sourcesPollMs(scope.focused, streamLive, q.state.data as NotebookSource[] | undefined),
  });
}

export function useOutputs(scope: Scope) {
  const streamLive = useStreamLive();
  return useQuery({
    queryKey: notebookKey(scope, "outputs"),
    queryFn: () => calls.outputs(scope.notebookId),
    enabled: ready(scope),
    refetchInterval: (q) => outputsPollMs(scope.focused, streamLive, q.state.data as StudioOutput[] | undefined),
  });
}

/** The notebook's chats, the latest first: the first is its one running chat (the key the chat engine shares). */
export function useNotebookThreads(scope: Scope, enabled = true) {
  return useQuery({
    queryKey: notebookKey(scope, "threads"),
    queryFn: () => calls.notebookThreads(scope.notebookId),
    enabled: ready(scope) && enabled,
  });
}

/**
 * The automatic name (the web's useNotebookWithAutoTitle): a source that just
 * finished indexing may have named the notebook, so a watch starts and the
 * notebook is read again until the name arrives; the name is copied into
 * the home list's cache, so the home shows it too. The old title stays
 * painted until then; nothing flashes.
 */
export function useAutoTitle(scope: Scope, notebook: Notebook | undefined, sources: NotebookSource[] | undefined): void {
  const queryClient = useQueryClient();
  const readyCount = readySourceCount(sources);
  const previousReady = useRef<number | null>(null);
  useEffect(() => {
    const before = previousReady.current;
    previousReady.current = sources ? readyCount : before;
    if (before !== null && sources && readyCount > before) watchTitle(scope.notebookId, notebook);
  }, [readyCount, sources, notebook, scope.notebookId]);

  useEffect(() => {
    if (!notebook || !ready(scope)) return;
    queryClient.setQueryData<Notebook[]>(accountKey(scope.accountId, "notebooks"), (list) => withNotebookName(list, notebook));
  }, [notebook, queryClient, scope]);
}

/** The notes filed in the notebook (GET /api/v1/notes?notebook_id=), shown in its Studio with the outputs (the key refreshNotes reads again). */
export function useNotebookNotes(scope: Scope) {
  return useQuery({
    queryKey: notebookNotesKey(scope.accountId ?? "-", scope.notebookId),
    queryFn: () => notebookNotes(scope.notebookId),
    enabled: ready(scope),
  });
}

/**
 * What a notebook chat's finished turn makes stale: the Studio's outputs,
 * because an artifact, video or podcast the chat made is listed there in the
 * same transaction that made it (soloclef_studio/notebookoutput), and the
 * Sources, because the chat may have added papers and pages (add_sources).
 * The change stream would say so too when it is connected, but a turn's end
 * is the moment the person looks, so the lists are read again then, as the
 * web does (notebook-followups.tsx). Nothing is read for a scope with no
 * account yet.
 */
export function refreshAfterTurn(queryClient: QueryClient, scope: Scope): void {
  if (!ready(scope)) return;
  void queryClient.invalidateQueries({ queryKey: notebookKey(scope, "outputs") });
  void queryClient.invalidateQueries({ queryKey: notebookKey(scope, "sources") });
}
