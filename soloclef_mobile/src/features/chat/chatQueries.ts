// What the chat reads beside the thread itself (plan §2.3), as React Query
// hooks keyed under the account (lib/api/queryKeys.ts): the
// saved prompts, the agent's tools and which are switched off on this phone,
// whether the account can chat, the models to pick from, the keyed tools
// the Tools menu may offer, the action log, suggested questions and
// follow-ups, a cited chunk, a source's guide, an artifact's files.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useSyncExternalStore } from "react";

import { parseAnswer } from "../../lib/api/answers";
import { calls, api } from "../../lib/api/instance";
import { accountKey } from "../../lib/api/queryKeys";
import { fetchActions, type AgentAction } from "../../lib/chat/actions";
import { CITATION_CHUNK_WINDOW } from "../../lib/chat/citationTarget";
import type { SavedPrompt } from "../../lib/chat/prompts";
import { artifactManifestSchema, type ArtifactManifest } from "../../lib/studio/manifest";
import { useStreamLive } from "../../lib/live/current";
import { disabledToolsKey, disabledToolsLoaded, disabledToolsOf, loadDisabledTools, setDisabledTools, subscribeDisabledTools, toggleDisabledGroup, toggleDisabledTool } from "../../lib/chat/disabledTools";
import type { ModelChoice } from "../settings/api";
import { withChoice } from "../settings/models/modelChoice";
import { useDelayedFlag } from "../../ui/useDelayedFlag";

export type Scope = { accountId: string | undefined };

const acct = (s: Scope) => s.accountId ?? "-";
const ready = (s: Scope) => !!s.accountId;

/** The account's saved prompts (the / panel). */
export function usePrompts(scope: Scope) {
  return useQuery({
    queryKey: accountKey(acct(scope), "prompts"),
    // The answer as the server sent it is what is kept (the Prompts screen reads the same key,
    // features/prompts/promptQueries.ts); the / panel's own rows are made from it on the way out.
    queryFn: () => calls.prompts(),
    select: (prompts): SavedPrompt[] => prompts.map((p) => ({ id: p.id, name: p.name, prompt: p.prompt, mode: p.mode })),
    enabled: ready(scope),
    staleTime: 60_000,
  });
}

/** Every tool the agent has (the Tools sheet). */
export function useAgentTools(scope: Scope) {
  // A minute, not five: the list follows the account's connections, and a
  // mailbox or MCP server just added should be in the sheet soon after.
  return useQuery({ queryKey: accountKey(acct(scope), "agent-tools"), queryFn: calls.agentTools, enabled: !!scope.accountId, staleTime: 60_000 });
}

/**
 * The tools switched off on this phone for the account (sent as
 * `disabled_tools` with every turn; lib/chat/disabledTools.ts keeps one list
 * that the Tools sheet and the chat share).
 */
export function useDisabledTools(scope: Scope): { disabled: string[]; toggle: (name: string) => void; toggleGroup: (names: readonly string[]) => void; set: (names: string[]) => void; loaded: boolean } {
  const key = disabledToolsKey(acct(scope));
  useEffect(() => {
    void loadDisabledTools(key);
  }, [key]);
  const disabled = useSyncExternalStore(subscribeDisabledTools, () => disabledToolsOf(key), () => disabledToolsOf(key));
  const loaded = useSyncExternalStore(subscribeDisabledTools, () => disabledToolsLoaded(key), () => disabledToolsLoaded(key));
  const toggle = useCallback((name: string) => toggleDisabledTool(key, name), [key]);
  const toggleGroup = useCallback((names: readonly string[]) => toggleDisabledGroup(key, names), [key]);
  const set = useCallback((names: string[]) => setDisabledTools(key, names), [key]);
  return { disabled, toggle, toggleGroup, set, loaded };
}

/** Whether the account can chat (a chat model is set up): "Chat is unavailable right now" otherwise. */
export function useLlmSetupStatus(scope: Scope) {
  return useQuery({ queryKey: accountKey(acct(scope), "llm-setup-status"), queryFn: () => calls.llmSetupStatus(), enabled: ready(scope), staleTime: 60_000 });
}

/**
 * The account's chat model and the menu the Model sheet offers
 * (GET/PUT /api/v1/users/me/chat-model, by the model proxy's own names).
 * The same key as More → Models, so both show one choice. A pick shows at
 * once and goes back to what it was if the server refuses it (a model the
 * proxy no longer offers), with the server's sentence.
 */
export function useChatModel(scope: Scope) {
  const queryClient = useQueryClient();
  const key = accountKey(acct(scope), "chat-model");
  const query = useQuery({ queryKey: key, queryFn: calls.chatModel, enabled: ready(scope), staleTime: 60_000 });
  const choose = useMutation({
    mutationFn: (model: string | null) => calls.setChatModel(model),
    onMutate: async (model) => {
      await queryClient.cancelQueries({ queryKey: key });
      const before = queryClient.getQueryData<ModelChoice>(key);
      if (before) queryClient.setQueryData<ModelChoice>(key, withChoice(before, model));
      return { before };
    },
    onError: (_e, _model, context) => {
      if (context?.before) queryClient.setQueryData(key, context.before);
    },
    onSuccess: (data) => queryClient.setQueryData(key, data),
  });
  return { choice: query.data, loading: query.isPending, error: query.error, choose };
}

/** The thread's action log (what the chat changed), refreshed when a turn ends (ChatPane). */
export function useThreadActions(scope: Scope, threadId: number | null) {
  const queryClient = useQueryClient();
  const key = accountKey(acct(scope), "thread", threadId ?? 0, "actions");
  const query = useQuery({ queryKey: key, queryFn: () => fetchActions(api, threadId!), enabled: ready(scope) && !!threadId, staleTime: 15_000, meta: { noPersist: true } });
  const set = useCallback((next: AgentAction[]) => queryClient.setQueryData(key, next), [queryClient, key]);
  const refresh = useCallback(() => void queryClient.invalidateQueries({ queryKey: key }), [queryClient, key]);
  return { actions: query.data ?? [], set, refresh };
}

/** Three questions from the notebook's sources, for an empty chat with sources. */
export function useChatSuggestions(scope: Scope, notebookId: number, enabled: boolean) {
  const query = useQuery({
    queryKey: accountKey(acct(scope), "notebook", notebookId, "chat-suggestions"),
    queryFn: () => calls.chatSuggestions(notebookId),
    enabled: ready(scope) && enabled,
    staleTime: 10 * 60_000,
  });
  return { suggestions: query.data?.suggestions ?? [], loading: query.isPending && enabled, failed: !!query.error };
}

/** A finished answer's follow-ups are asked for this long after it settles: 1.2 s (the web waits for the answer to be re-keyed). docs/limits.md, "Chat". */
export const FOLLOWUPS_SETTLE_MS = 1200;

/** Three follow-up questions under the latest answer, once per answer. */
export function useFollowups(scope: Scope, notebookId: number, messageId: string | null, answer: string, enabled: boolean) {
  const settled = useDelayedFlag(enabled && !!messageId && answer.trim().length > 0, FOLLOWUPS_SETTLE_MS);
  const query = useQuery({
    queryKey: accountKey(acct(scope), "notebook", notebookId, "followups", messageId ?? "-"),
    queryFn: () => calls.followups(notebookId, answer),
    enabled: ready(scope) && settled,
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
    meta: { noPersist: true },
  });
  return { suggestions: settled ? (query.data?.suggestions ?? []) : [], loading: settled && query.isPending, shown: settled };
}

/** A cited chunk with its neighbours. */
export function useCitedDocument(scope: Scope, chunkId: number | null) {
  return useQuery({
    queryKey: accountKey(acct(scope), "citation", chunkId ?? 0, CITATION_CHUNK_WINDOW),
    queryFn: () => calls.documentByChunk(chunkId!, CITATION_CHUNK_WINDOW),
    enabled: !!scope.accountId && chunkId !== null,
    staleTime: 5 * 60_000,
  });
}

/** A source's guide (summary). */
export function useSourceGuide(scope: Scope, notebookId: number, sourceId: number | null) {
  return useQuery({
    queryKey: accountKey(acct(scope), "notebook", notebookId, "source", sourceId ?? 0, "guide"),
    queryFn: () => calls.sourceGuide(notebookId, sourceId!),
    enabled: ready(scope) && sourceId !== null,
    staleTime: 10 * 60_000,
  });
}

export type { ArtifactManifest };

/**
 * A saved artifact's files (the card shows its image or offers its download).
 * The same key, read and checked the same way, as the Studio's (features/studio/
 * queries.ts useManifest): before, this one kept the answer unchecked under
 * that key, so either screen could draw the other's copy.
 */
export function useArtifactManifest(scope: Scope, artifactId: number | null) {
  return useQuery({
    queryKey: accountKey(acct(scope), "artifact", artifactId ?? 0, "manifest"),
    queryFn: async () => parseAnswer("GET /api/v1/artifacts/{artifact_id}/manifest", artifactManifestSchema, await calls.artifactManifest(artifactId!)),
    enabled: ready(scope) && artifactId !== null,
    staleTime: 5_000,
  });
}

/** A video job's state, read every 4 s while it runs and the change stream is not connected (the Studio outputs' rate). docs/limits.md, "Polling". */
export const DELIVERABLE_POLL_MS = 4000;

/** Whether to read a video job again now: the stream not connected (with it, an `outputs` notice makes the job stale), and the job still going. */
export function deliverablePollMs(streamLive: boolean, status: string | undefined): number | false {
  return !streamLive && (status === "queued" || status === "running" || status === "cancelling") ? DELIVERABLE_POLL_MS : false;
}

export function useDeliverableJob(scope: Scope, jobId: number | null) {
  const streamLive = useStreamLive();
  return useQuery({
    queryKey: accountKey(acct(scope), "deliverable-job", jobId ?? 0),
    queryFn: () => calls.deliverableJob(jobId!),
    enabled: ready(scope) && jobId !== null,
    refetchInterval: (q) => deliverablePollMs(streamLive, (q.state.data as { status?: string } | undefined)?.status),
  });
}

/** The original behind a cited document (a PDF to open at a page). */
export function useViewManifest(scope: Scope, documentId: number | null) {
  return useQuery({
    queryKey: accountKey(acct(scope), "document", documentId ?? 0, "view-manifest"),
    queryFn: () => calls.viewManifest(documentId!),
    enabled: ready(scope) && documentId !== null,
    staleTime: 60_000,
  });
}

/** Whether the account's chat model may run automations (the create-automation card's Approve). */
export function useAutomationEligibility(scope: Scope, enabled: boolean) {
  return useQuery({
    queryKey: accountKey(acct(scope), "automation-eligibility"),
    queryFn: () => calls.automationModelEligibility(),
    enabled: ready(scope) && enabled,
    staleTime: 60_000,
  });
}

