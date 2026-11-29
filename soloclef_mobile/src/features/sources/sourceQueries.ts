// The Sources pane's reads and writes. A switch (one source, or Select all)
// shows at once and goes through the outbox (plan §3.3: it waits offline and
// is sent in order; a refusal is kept with its reason). Adding and removing
// are sent at once and never queued (a remove is a delete). The source guide
// is kept 5 minutes, as on the web. Which documents Nextcloud can refresh is
// read once a minute, as on the web.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";

import { calls } from "../../lib/api/instance";
import type { NotebookSource } from "../../lib/api/models";
import { accountKey } from "../../lib/api/queryKeys";
import { send } from "../../lib/outbox/outbox";
import { useAccountScope } from "../settings/account";
import { sourcesApi, type SourceTarget } from "./api";
import { withToggled } from "./sourceSelection";

/** A source guide is kept 5 minutes (`5 * 60_000` ms), as on the web. docs/limits.md, "Mirrored from the server". */
export const GUIDE_STALE_MS = 5 * 60_000;

/** Which documents came from Nextcloud is read again after 60 s (`60_000` ms), as on the web. docs/limits.md, "Mirrored from the server". */
export const REFRESHABLE_STALE_MS = 60_000;

export type Scope = { accountId: string; notebookId: number };

export const sourcesKey = (s: Scope) => accountKey(s.accountId, "notebook", s.notebookId, "sources");
const notebookKey = (s: Scope) => accountKey(s.accountId, "notebook", s.notebookId);
const notebooksKey = (s: Scope) => accountKey(s.accountId, "notebooks");
export const guideKey = (s: Scope, sourceId: number) => accountKey(s.accountId, "notebook", s.notebookId, "guide", sourceId);

/** The open notebook's scope, or null until the account is known. */
export function useSourceScope(notebookId: number): Scope | null {
  const { accountId } = useAccountScope();
  if (!accountId) return null;
  return { accountId, notebookId };
}

export function useSourceMutations(scope: Scope | null) {
  const queryClient = useQueryClient();
  const refreshCounts = useCallback(() => {
    if (!scope) return;
    void queryClient.invalidateQueries({ queryKey: notebookKey(scope), exact: true });
    void queryClient.invalidateQueries({ queryKey: notebooksKey(scope), exact: true });
  }, [queryClient, scope]);

  /** Read the list again (after an import linked sources elsewhere, or an upload landed). */
  const refresh = useCallback(() => {
    if (!scope) return;
    void queryClient.invalidateQueries({ queryKey: sourcesKey(scope) });
    refreshCounts();
  }, [queryClient, scope, refreshCounts]);

  /** A switch: shown at once, sent through the outbox. */
  const toggle = useCallback(
    (sourceId: number | "all", enabled: boolean) => {
      if (!scope) return;
      const key = sourcesKey(scope);
      queryClient.setQueryData<NotebookSource[]>(key, (current) => (current ? withToggled(current, sourceId, enabled) : current));
      const path = sourcesApi.togglePath(scope.notebookId, sourceId);
      const label = sourceId === "all" ? (enabled ? "Select all sources" : "Clear all sources") : `${enabled ? "Switch on" : "Switch off"} source`;
      void send(sourceId === "all" ? "POST" : "PATCH", path, { enabled }, { key: `source-toggle:${scope.notebookId}:${sourceId}`, label }).then(refreshCounts);
    },
    [queryClient, scope, refreshCounts],
  );

  const add = useMutation({
    mutationFn: (targets: SourceTarget[]) => {
      if (!scope) throw new Error("No notebook");
      return sourcesApi.add(scope.notebookId, targets);
    },
    onSuccess: (sources) => {
      if (scope) queryClient.setQueryData(sourcesKey(scope), sources);
      refreshCounts();
    },
  });

  const remove = useMutation({
    mutationFn: (sourceId: number) => {
      if (!scope) throw new Error("No notebook");
      return sourcesApi.remove(scope.notebookId, sourceId);
    },
    onMutate: async (sourceId) => {
      if (!scope) return { previous: undefined };
      const key = sourcesKey(scope);
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<NotebookSource[]>(key);
      if (previous) queryClient.setQueryData(key, previous.filter((s) => s.id !== sourceId));
      return { previous };
    },
    onError: (_error, _sourceId, context) => {
      if (scope && context?.previous) queryClient.setQueryData(sourcesKey(scope), context.previous);
    },
    onSettled: refreshCounts,
  });

  /** The notebook's full list, as the server answered (a research import, a read page). */
  const replaceList = useCallback(
    (sources: NotebookSource[]) => {
      if (!scope) return;
      queryClient.setQueryData(sourcesKey(scope), sources);
      refreshCounts();
    },
    [queryClient, scope, refreshCounts],
  );

  return { toggle, add, remove, refresh, replaceList };
}

export function useSourceGuide(scope: Scope | null, sourceId: number | null) {
  return useQuery({
    queryKey: scope ? guideKey(scope, sourceId ?? 0) : ["guide-none"],
    queryFn: () => sourcesApi.guide(scope!.notebookId, sourceId!),
    enabled: !!scope && sourceId !== null,
    staleTime: GUIDE_STALE_MS,
  });
}

/** Document id → the Nextcloud connection that can refresh it (this person's own picks). */
export function useNextcloudRefreshable(scope: Pick<Scope, "accountId"> | null) {
  return useQuery({
    queryKey: scope ? accountKey(scope.accountId, "nextcloud-refreshable") : ["nextcloud-refreshable-none"],
    queryFn: async () => {
      const reply = await sourcesApi.nextcloudRefreshable();
      return Object.fromEntries(reply.documents.map((d) => [d.document_id, d.connector_id])) as Record<number, number>;
    },
    enabled: !!scope,
    staleTime: REFRESHABLE_STALE_MS,
    retry: false,
  });
}

/** The parser choice (Local or Cloud) this server offers: read once an hour, as on the web. */
export function useEtlCapabilities(accountId: string | undefined) {
  return useQuery({
    queryKey: accountKey(accountId ?? "-", "etl-capabilities"),
    queryFn: sourcesApi.etlCapabilities,
    enabled: !!accountId,
    staleTime: 60 * 60_000,
  });
}

/** The sources of a notebook (the notebook screen's query, shared by the pages opened from it). */
export function useNotebookSources(scope: Scope | null) {
  return useQuery({
    queryKey: scope ? sourcesKey(scope) : ["sources-none"],
    queryFn: () => calls.sources(scope!.notebookId),
    enabled: !!scope,
  });
}
