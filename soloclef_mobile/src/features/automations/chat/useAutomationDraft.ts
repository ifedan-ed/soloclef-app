// One automation draft's card state: the draft as the server holds it, and
// what a person does with it: Create, Discard, and the edits the card keeps
// on the draft as they make them (keep).
//
// The view is a query under the account (lib/api/queryKeys.ts), so a card a
// chat list recycles shows at once from the cache instead of loading again.
// The server publishes no notice for drafts, so nothing here polls and
// lib/live/invalidation.ts has no key for it: the view is read when the
// card mounts, by the app's own resync, and after each press.
//
// Nothing is sent on its own. Create and Discard run only from a press,
// refuse while one is in flight, and a refusal keeps the person's edits with
// the server's sentence shown; a 409 (the draft moved on elsewhere: created
// in another window, or replaced) reads the draft again so the card says
// what it is now.
//
// keep() saves the person's edits on the draft (the form calls it a moment
// after they stop changing it: lib/draftAutosave.ts), each over the version
// the form started from or last kept (the form holds it). That is what lets
// the chat, asked for a change, start from the person's version rather than
// its own (soloclef_assistant/automationdrafts, revise.go). The version is the
// form's, not the latest read's: a resync that found another device's save
// must not let this card's save go over it. A save over a version the draft
// no longer has is refused by the server: the card reads the draft again,
// starts its form afresh from it (generation) and says the change was not kept.
import { useQueryClient, useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";

import { ApiError, failureText } from "../../../lib/api/errors";
import { useAutomationScope } from "../queries";
import type { AutomationCreateRequest } from "../schemas";
import { automationDraftsApi } from "./draftsApi";

export type DraftBusy = "create" | "discard" | null;

/** Whether the card's edits are kept on the draft yet: what the card says under its buttons. */
export type KeepState = "idle" | "saving" | "saved";

export function useAutomationDraft(draftId: string) {
  const scope = useAutomationScope();
  const queryClient = useQueryClient();
  const key = scope.key("automation-draft", draftId);
  const query = useQuery({
    queryKey: key,
    queryFn: () => automationDraftsApi.get(draftId),
    enabled: scope.ready,
    // A missing draft (or another account's) is 404 every time: asking again only delays saying so.
    retry: (failures, error) => !(error instanceof ApiError && error.status === 404) && failures < 1,
  });
  const [busy, setBusy] = useState<DraftBusy>(null);
  const [problem, setProblem] = useState<string | null>(null);
  // A ref as well as state: two presses inside one render would both see the
  // old state, and only one may reach the server.
  const inFlight = useRef(false);
  const [keepState, setKeepState] = useState<KeepState>("idle");
  const [generation, setGeneration] = useState(0);
  const keeping = useRef(false);

  const refresh = () => queryClient.invalidateQueries({ queryKey: key, exact: true });

  /** Runs one press: one at a time, the server's sentence kept on failure. */
  const act = async (which: Exclude<DraftBusy, null>, run: () => Promise<void>, fallback: string) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(which);
    setProblem(null);
    try {
      await run();
    } catch (error) {
      setProblem(failureText(error, fallback));
      if (error instanceof ApiError && error.status === 409) await refresh();
    } finally {
      inFlight.current = false;
      setBusy(null);
    }
  };

  const create = (request: AutomationCreateRequest) =>
    act(
      "create",
      async () => {
        const created = await automationDraftsApi.create(request, draftId);
        // The new automation's page can open at once from the answer; the list reads itself again.
        queryClient.setQueryData(scope.key("automation", created.id), created);
        await queryClient.invalidateQueries({ queryKey: scope.key("automations") });
        await refresh();
      },
      "Couldn't create the automation. Try again.",
    );

  const discard = () =>
    act(
      "discard",
      async () => {
        queryClient.setQueryData(key, await automationDraftsApi.discard(draftId));
      },
      "Couldn't discard the draft. Try again.",
    );

  /** Keeps `request` over `version` (the form's); the version kept, or undefined when it was not. */
  const keep = async (request: AutomationCreateRequest, version: string): Promise<string | undefined> => {
    if (keeping.current || inFlight.current) return undefined;
    keeping.current = true;
    setKeepState("saving");
    try {
      const kept = await automationDraftsApi.save(draftId, version, request);
      queryClient.setQueryData(key, kept);
      setKeepState("saved");
      setProblem(null);
      return kept.version;
    } catch (error) {
      setKeepState("idle");
      setProblem(failureText(error, "Couldn't keep your change. Try again."));
      if (error instanceof ApiError && (error.status === 409 || error.status === 410)) {
        // Moved on underneath: read it again, and start the form from it.
        await refresh();
        setGeneration((g) => g + 1);
      }
      return undefined;
    } finally {
      keeping.current = false;
    }
  };

  /** The draft is gone for this person: missing, or another account's (the server answers both with 404). */
  const notFound = query.error instanceof ApiError && query.error.status === 404;
  return { view: query.data, loading: query.isPending, error: query.error, notFound, reload: () => void query.refetch(), busy, problem, create, discard, keep, keepState, generation };
}
