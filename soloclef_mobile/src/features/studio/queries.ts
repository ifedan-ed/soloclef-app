// The Studio's reads and writes over the app's one client (plan §2.5): the
// outputs (lib notebookQueries.ts polls them every 4 s while one is being
// made), an output's prompt and sources, an artifact's manifest, a report's
// reading view, the report templates, the ideas for the focus box, and the
// generate, rename and delete calls. Keys start with the account
// (lib/api/queryKeys.ts). Nothing here is queued offline: a generation is
// only made by the server's answer, and a rename or delete is confirmed by the
// server's answer.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useIsFocused } from "expo-router";

import { parseAnswer } from "../../lib/api/answers";
import { calls } from "../../lib/api/instance";
import type { StudioOutput } from "../../lib/api/models";
import { accountKey } from "../../lib/api/queryKeys";
import type { Schemas } from "../../lib/api/typed";
import { type StudioKind } from "../../lib/studio/catalog";
import { artifactManifestSchema, type ArtifactManifest } from "../../lib/studio/manifest";
import { markStarted } from "../../lib/studio/notify";
import type { StudioRequestBody } from "../../lib/studio/request";
import { useOutputs } from "../notebooks/notebook/notebookQueries";
import { useAccountScope } from "../settings/account";
import { maybeAskPushPermission } from "../../lib/push/permission";
import { sheets } from "../../ui/sheets/sheetQueue";

export type StudioScope = { accountId: string; notebookId: number };

/** An output's prompt and sources, and a report's reading view, count as fresh for 60 s. docs/limits.md, "Studio". */
export const OUTPUT_VIEW_STALE_MS = 60_000;
/** A manifest is read again after 5 s when its page is opened or comes back: it carries the study state. docs/limits.md, "Studio". */
export const MANIFEST_STALE_MS = 5_000;
/** The report templates and the audio languages count as fresh for 5 minutes. docs/limits.md, "Studio". */
export const SETTINGS_STALE_MS = 5 * 60_000;
/** The ideas for the focus box count as fresh for 10 minutes (the backend caches its pool as long). docs/limits.md, "Studio". */
export const SUGGESTIONS_STALE_MS = 10 * 60_000;

/** The account and notebook every Studio read is filed under; null until the account is known. */
export function useStudioScope(notebookId: number): { scope: StudioScope | null; focused: boolean } {
  const { accountId } = useAccountScope();
  const focused = useIsFocused();
  const scope = accountId ? { accountId, notebookId } : null;
  return { scope, focused };
}

const key = (s: StudioScope | null, ...rest: (string | number)[]) => accountKey(s?.accountId ?? "-", ...rest);

export function outputsKey(s: StudioScope | null) {
  return key(s, "notebook", s?.notebookId ?? 0, "outputs");
}

/** `enabled` false (a public link's report, which has no notebook of the visitor's) reads nothing. */
export function useStudioOutputs(notebookId: number, enabled = true) {
  const { scope, focused } = useStudioScope(notebookId);
  return useOutputs({ accountId: enabled ? scope?.accountId : undefined, notebookId, focused });
}

/**
 * One output, from the notebook's list (polled while it is being made).
 * `failed` when the list could not be read, or has none kept and its read is
 * held until the phone is back online (React Query's `isPaused`): the page
 * says so with Try again (`retry`) rather than "Loading…" for ever.
 */
export function useStudioOutput(notebookId: number, outputId: number): { output: StudioOutput | null; loading: boolean; failed: boolean; retry: () => void } {
  const outputs = useStudioOutputs(notebookId);
  const held = outputs.isPending && outputs.isPaused;
  return {
    output: outputs.data?.find((o) => o.id === outputId) ?? null,
    loading: outputs.isPending && !held,
    failed: outputs.isError || held,
    retry: () => void outputs.refetch(),
  };
}

export function useOutputView(scope: StudioScope | null, outputId: number) {
  return useQuery({
    queryKey: key(scope, "notebook", scope?.notebookId ?? 0, "output", outputId, "view"),
    queryFn: () => calls.outputView(scope!.notebookId, outputId),
    enabled: !!scope && outputId > 0,
    staleTime: OUTPUT_VIEW_STALE_MS,
  });
}

export function manifestKey(scope: StudioScope | null, artifactId: number) {
  return key(scope, "artifact", artifactId, "manifest");
}

/** An artifact's manifest, checked against the shape the web reads. */
export function useManifest(scope: StudioScope | null, artifactId: number | null | undefined) {
  return useQuery({
    queryKey: manifestKey(scope, artifactId ?? 0),
    queryFn: async () => parseAnswer("GET /api/v1/artifacts/{artifact_id}/manifest", artifactManifestSchema, await calls.manifest(artifactId!)),
    enabled: !!scope && !!artifactId && artifactId > 0,
    staleTime: MANIFEST_STALE_MS,
  });
}

export function useReportView(scope: StudioScope | null, outputId: number, enabled: boolean) {
  const queryClient = useQueryClient();
  const viewKey = key(scope, "notebook", scope?.notebookId ?? 0, "output", outputId, "report-view");
  const view = useQuery({
    queryKey: viewKey,
    queryFn: () => calls.reportView(scope!.notebookId, outputId),
    enabled: enabled && !!scope && outputId > 0,
    staleTime: OUTPUT_VIEW_STALE_MS,
  });
  const store = (next: Schemas["ReportViewRead"]) => queryClient.setQueryData(viewKey, next);
  // Add starts a paid generation: sent at once, never queued (decision 14); the answer is the whole view.
  const add = useMutation({
    mutationFn: (suggestionId: string) => calls.addReportSuggestion(scope!.notebookId, outputId, suggestionId),
    onSuccess: (next) => {
      store(next);
      void queryClient.invalidateQueries({ queryKey: outputsKey(scope) });
    },
  });
  // Dismiss changes nothing paid: shown at once, the server's answer replaces it.
  const dismiss = useMutation({
    mutationFn: (suggestionId: string) => calls.dismissReportSuggestion(scope!.notebookId, outputId, suggestionId),
    onMutate: (suggestionId) => {
      const previous = queryClient.getQueryData<Schemas["ReportViewRead"]>(viewKey);
      if (previous) store({ ...previous, suggestions: previous.suggestions.map((s) => (s.id === suggestionId ? { ...s, state: "dismissed" as const } : s)) });
      return { previous };
    },
    onError: (_error, _id, context) => {
      if (context?.previous) store(context.previous);
    },
    onSuccess: store,
  });
  return { view, add, dismiss };
}

export function reportTemplatesKey(scope: StudioScope | null) {
  return key(scope, "report-templates");
}

export function useReportTemplates(scope: StudioScope | null, enabled: boolean) {
  return useQuery({ queryKey: reportTemplatesKey(scope), queryFn: () => calls.reportTemplates(), enabled: enabled && !!scope, staleTime: SETTINGS_STALE_MS });
}

export function suggestionsKey(scope: StudioScope | null, kind: StudioKind, variant: string, language: string) {
  return key(scope, "notebook", scope?.notebookId ?? 0, "suggestions", kind, variant, language);
}

/** Ideas for the focus box, from the backend's cached pool (the sheet rotates through it). */
export function useSuggestions(scope: StudioScope | null, kind: StudioKind, variant: string, language: string, enabled: boolean) {
  return useQuery({
    queryKey: suggestionsKey(scope, kind, variant, language),
    queryFn: () => calls.suggestions(scope!.notebookId, kind, { variant, language }),
    enabled: enabled && !!scope,
    staleTime: SUGGESTIONS_STALE_MS,
  });
}

/** The audio provider's languages (BCP-47 tags). */
export function usePodcastLanguages(enabled: boolean) {
  return useQuery({ queryKey: ["podcast-languages"], queryFn: () => calls.podcastLanguages(), enabled, staleTime: SETTINGS_STALE_MS });
}

export function useStudioMutations(scope: StudioScope | null) {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: outputsKey(scope) });
  const generate = useMutation({
    mutationFn: (body: StudioRequestBody) => calls.generate(scope!.notebookId, body as Parameters<typeof calls.generate>[1]),
    onSuccess: (output) => {
      markStarted(output.id);
      // The first Generate earns the app's one ask to send notifications (plan §6), once the sheet has gone.
      sheets.whenClear(() => void maybeAskPushPermission("output"));
      // The new row shows at once; the poll follows its progress.
      queryClient.setQueryData<StudioOutput[]>(outputsKey(scope), (current) => (current ? [output, ...current.filter((o) => o.id !== output.id)] : [output]));
      void refresh();
    },
  });
  const rename = useMutation({
    mutationFn: ({ outputId, title }: { outputId: number; title: string }) => calls.renameOutput(scope!.notebookId, outputId, title),
    onSuccess: (output) => {
      queryClient.setQueryData<StudioOutput[]>(outputsKey(scope), (current) => current?.map((o) => (o.id === output.id ? output : o)));
      void refresh();
    },
  });
  const remove = useMutation({
    mutationFn: (outputId: number) => calls.deleteOutput(scope!.notebookId, outputId),
    onSuccess: (_void, outputId) => {
      queryClient.setQueryData<StudioOutput[]>(outputsKey(scope), (current) => current?.filter((o) => o.id !== outputId));
      void refresh();
    },
  });
  return { generate, rename, remove };
}

/** Put a manifest the server answered (with a new study state) in place of the cached one. */
export function useStoreManifest(scope: StudioScope | null, artifactId: number) {
  const queryClient = useQueryClient();
  return (patch: Partial<ArtifactManifest>) => queryClient.setQueryData<ArtifactManifest>(manifestKey(scope, artifactId), (current) => (current ? { ...current, ...patch } : current));
}
