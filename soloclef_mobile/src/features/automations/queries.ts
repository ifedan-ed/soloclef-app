// The automations screens' data (plan §2.6): the list, one automation, its
// runs (kept current by the change stream, lib/live/, or polled while it is
// not connected: runsLive.ts), one run, and every change with
// its toast; the lists the builder needs (notebooks, mentions). Query keys
// start with the account (lib/api/queryKeys.ts): every automation is its own.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";

import { errorMessage } from "../../lib/api/errors";
import { calls } from "../../lib/api/instance";
import { accountKey } from "../../lib/api/queryKeys";
import { useStreamLive } from "../../lib/live/current";
import { useToast } from "../../ui/Toast";
import { useAccountScope } from "../settings/account";
import { automationCalls } from "./api";
import type { Mention } from "./lib/mentions";
import { statusToast } from "./lib/words";
import type { AutomationCreate, AutomationStatus, AutomationUpdate, Run, TriggerCreate, TriggerUpdate } from "./model";
import { runPollMs, runRow, runsPollMs, shownRuns } from "./runsLive";

/** How long after the last keystroke the @mention list asks the server: 300 ms. docs/limits.md, "Interface" (Automations). */
export const MENTION_SEARCH_DEBOUNCE_MS = 300;

/** The account every automations key hangs from. */
export function useAutomationScope() {
  const { accountId, loading, error } = useAccountScope();
  const ready = !!accountId;
  const key = useMemo(() => (...rest: (string | number)[]) => accountKey(accountId ?? "-", ...rest), [accountId]);
  return { accountId, ready, loading, error, key };
}

export function useAutomationsList() {
  const scope = useAutomationScope();
  const query = useQuery({
    queryKey: scope.key("automations"),
    queryFn: () => automationCalls.list(),
    enabled: scope.ready,
  });
  return { ...query, scope };
}

export function useAutomation(automationId: number) {
  const scope = useAutomationScope();
  return useQuery({
    queryKey: scope.key("automation", automationId),
    queryFn: () => automationCalls.get(automationId),
    enabled: scope.ready && Number.isInteger(automationId) && automationId > 0,
  });
}

/** The automation's runs, newest first (the REST list, kept current by the stream or polled while a run is going). */
export function useAutomationRuns(automationId: number, focused: boolean) {
  const scope = useAutomationScope();
  const streamLive = useStreamLive();
  const query = useQuery({
    queryKey: scope.key("automation", automationId, "runs"),
    queryFn: () => automationCalls.runs(automationId),
    enabled: scope.ready,
    refetchInterval: (q) => runsPollMs(focused, streamLive, (q.state.data as { items: { status: Run["status"] }[] } | undefined)?.items),
  });
  const runs = useMemo(() => shownRuns(query.data?.items), [query.data]);
  return { runs, total: query.data?.total, isPending: query.isPending, error: query.error, refetch: query.refetch };
}

/** One run: the REST record (its output, artifacts, inputs, error, steps), read again on each `automations` notice or polled while it runs. */
export function useRun(automationId: number, runId: number, focused: boolean) {
  const scope = useAutomationScope();
  const streamLive = useStreamLive();
  const query = useQuery({
    queryKey: scope.key("automation", automationId, "run", runId),
    queryFn: () => automationCalls.run(automationId, runId),
    enabled: scope.ready,
    refetchInterval: (q) => runPollMs(focused, streamLive, (q.state.data as Run | undefined)?.status),
  });
  const row = useMemo(() => runRow(query.data), [query.data]);
  return { run: query.data, row, isPending: query.isPending && !row, error: query.error, refetch: query.refetch };
}

/** Every change to automations, each with its toast and the keys it refreshes (the web's mutation atoms). */
export function useAutomationMutations() {
  const scope = useAutomationScope();
  const queryClient = useQueryClient();
  const toast = useToast();
  const refreshList = () => queryClient.invalidateQueries({ queryKey: scope.key("automations") });
  const refreshDetail = (id: number) => queryClient.invalidateQueries({ queryKey: scope.key("automation", id), exact: true });
  const failed = (what: string) => (e: unknown) => toast(errorMessage(e, `Failed to ${what}`), { error: true });

  const create = useMutation({
    mutationFn: (body: AutomationCreate) => automationCalls.create(body),
    onSuccess: (created) => {
      // The new automation's page opens next: it shows at once from the answer, then reads itself again.
      queryClient.setQueryData(scope.key("automation", created.id), created);
      void refreshList();
      toast("Automation created");
    },
    onError: failed("create automation"),
  });
  const update = useMutation({
    mutationFn: ({ id, body }: { id: number; body: AutomationUpdate }) => automationCalls.update(id, body),
    onSuccess: (_a, { id }) => {
      void refreshDetail(id);
      void refreshList();
      toast("Automation updated");
    },
    onError: failed("update automation"),
  });
  const setStatus = useMutation({
    // `from` is the status it had, for the toast's words (a restore reads differently from a pause).
    mutationFn: ({ id, status }: { id: number; status: AutomationStatus; from?: AutomationStatus }) => automationCalls.update(id, { status }),
    onSuccess: (_a, { id, status, from }) => {
      void refreshDetail(id);
      void refreshList();
      // Archiving (like pausing) cancels a run in flight on the server: the runs read again.
      if (status !== "active") void queryClient.invalidateQueries({ queryKey: scope.key("automation", id, "runs") });
      toast(statusToast(status, from));
    },
    onError: failed("update automation"),
  });
  const remove = useMutation({
    mutationFn: ({ id }: { id: number }) => automationCalls.remove(id),
    onSuccess: (_a, { id }) => {
      // Its detail and runs are dropped, never read again (a refetch would answer 404).
      queryClient.removeQueries({ queryKey: scope.key("automation", id) });
      void refreshList();
      toast("Automation deleted");
    },
  });
  const cancelRun = useMutation({
    mutationFn: ({ id, runId }: { id: number; runId: number }) => automationCalls.cancelRun(id, runId),
    onSuccess: (_a, { id, runId }) => {
      void queryClient.invalidateQueries({ queryKey: scope.key("automation", id, "runs") });
      void queryClient.invalidateQueries({ queryKey: scope.key("automation", id, "run", runId) });
      toast("Run cancelled");
    },
  });
  const addTrigger = useMutation({
    // `quiet`: part of a builder save, which says "Automation updated" once (a phone shows one toast at a time; the web stacks both).
    mutationFn: ({ id, body }: { id: number; body: TriggerCreate; quiet?: boolean }) => automationCalls.addTrigger(id, body),
    onSuccess: (_a, { id, quiet }) => {
      void refreshDetail(id);
      if (!quiet) toast("Trigger added");
    },
    onError: failed("add trigger"),
  });
  const updateTrigger = useMutation({
    mutationFn: ({ id, triggerId, body }: { id: number; triggerId: number; body: TriggerUpdate; quiet?: boolean }) => automationCalls.updateTrigger(id, triggerId, body),
    onSuccess: (_a, { id, quiet }) => {
      void refreshDetail(id);
      if (!quiet) toast("Trigger updated");
    },
    onError: failed("update trigger"),
  });
  const removeTrigger = useMutation({
    mutationFn: ({ id, triggerId }: { id: number; triggerId: number; quiet?: boolean }) => automationCalls.removeTrigger(id, triggerId),
    onSuccess: (_a, { id, quiet }) => {
      void refreshDetail(id);
      if (!quiet) toast("Trigger removed");
    },
  });
  return { create, update, setStatus, remove, cancelRun, addTrigger, updateTrigger, removeTrigger };
}

/** The account's notebooks, for a task's Answer from and Save each result as a note in (the home's own query). */
export function useNotebookChoices() {
  const scope = useAutomationScope();
  return useQuery({
    queryKey: scope.key("notebooks"),
    queryFn: () => calls.notebooks(),
    enabled: scope.ready,
  });
}

/**
 * Whether the account's chat model can run an automation now (GET
 * /automations/model-eligibility: `allowed`, and each violation's reason,
 * such as a model the proxy no longer offers). Read again each minute at
 * most: a change of model in More → Models reaches it on the next read.
 */
export function useModelEligibility(enabled = true) {
  const scope = useAutomationScope();
  return useQuery({ queryKey: scope.key("automation-model-eligibility"), queryFn: () => automationCalls.modelEligibility(), enabled: scope.ready && enabled, staleTime: 60_000 });
}

/** What "@query" in a task may mean: documents by title (asked of the server), folders and connectors (filtered here). */
export function useMentionSearch(query: string | null) {
  const scope = useAutomationScope();
  const q = (query ?? "").trim();
  const debounced = useDebounced(q, MENTION_SEARCH_DEBOUNCE_MS);
  const documents = useQuery({
    queryKey: scope.key("mention-documents", debounced),
    queryFn: () => automationCalls.documentTitles(debounced),
    enabled: scope.ready && query !== null,
    staleTime: 30_000,
  });
  const folders = useQuery({ queryKey: scope.key("folders"), queryFn: () => automationCalls.folders(), enabled: scope.ready && query !== null, staleTime: 60_000 });
  // The connectors carry their config: never saved on the phone (plan §3.3).
  const connectors = useQuery({ queryKey: scope.key("connectors"), queryFn: () => automationCalls.connectors(), enabled: scope.ready && query !== null, staleTime: 60_000, meta: { noPersist: true } });
  const lower = q.toLowerCase();
  const matches = useMemo<Mention[]>(() => {
    if (query === null) return [];
    const docs: Mention[] = (documents.data?.items ?? []).map((d) => ({ id: d.id, title: d.title, kind: "doc", document_type: String(d.document_type) }));
    const dirs: Mention[] = (folders.data ?? []).filter((f) => !lower || f.name.toLowerCase().includes(lower)).map((f) => ({ id: f.id, title: f.name, kind: "folder" }));
    const conns: Mention[] = (connectors.data ?? [])
      .filter((c) => !lower || c.name.toLowerCase().includes(lower))
      .map((c) => ({ id: c.id, title: c.name, kind: "connector", connector_type: String(c.connector_type), account_name: c.name }));
    return [...docs, ...dirs, ...conns];
  }, [query, documents.data, folders.data, connectors.data, lower]);
  return { matches, isPending: query !== null && (documents.isPending || q !== debounced) };
}

/** A value that follows `value` after `ms` of quiet. */
function useDebounced(value: string, ms: number): string {
  const [state, setState] = useState(value);
  useEffect(() => {
    if (state === value) return;
    const timer = setTimeout(() => setState(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms, state]);
  return state;
}
