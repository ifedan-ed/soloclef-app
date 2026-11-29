// What the Notebooks home and a notebook's … menu do to a notebook (plan
// §2.1), the web's use-notebook-actions.ts on the phone: create one that
// names itself, rename, change its emoji, configure its chat, pin it, copy
// it, delete it, delete your chat history in it. A change the server
// answers with the notebook goes into the detail and list caches at once.
//
// Pin and Customize (name, emoji) go through the outbox (plan §3.3): the
// caches change at once and the request waits for a connection; a refusal
// is kept in "Not saved". Everything else needs the server now: it is sent
// straight, and its failure is shown where it was asked for.
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";

import { calls } from "../../lib/api/instance";
import type { NotebookChanges } from "../../lib/api/endpoints";
import type { Notebook } from "../../lib/api/models";
import { accountKey } from "../../lib/api/queryKeys";
import { route } from "../../lib/api/typed";
import { send } from "../../lib/outbox/outbox";
import { NOTEBOOK_ICONS } from "./home/homeSections";
import { forgetLastNotebook } from "./lastNotebook";

/** A new notebook's name until it names itself (the backend's own default). */
export const UNTITLED = "Untitled notebook";
/** A notebook's name and its custom chat instructions are capped by the server. docs/limits.md, "Mirrored from the server". */
export const TITLE_MAX_CHARS = 200;
export const CHAT_INSTRUCTIONS_MAX_CHARS = 2000;

/** "{title} (copy)": the copy's name (the web's copy_title). */
export const copyTitle = (title: string) => `${title} (copy)`;

/** The web's defaultNotebookIcon: a new notebook's emoji, from the clock. */
export function defaultNotebookIcon(seed: number): string {
  return NOTEBOOK_ICONS[Math.abs(seed) % NOTEBOOK_ICONS.length];
}

type Scope = { accountId: string };

const listKey = (s: Scope) => accountKey(s.accountId, "notebooks");
const detailKey = (s: Scope, id: number) => accountKey(s.accountId, "notebook", id);

/** Put a changed notebook into the detail and list caches (the web's useStoreNotebook). */
export function storeNotebook(queryClient: QueryClient, scope: Scope, notebook: Notebook): void {
  queryClient.setQueryData(detailKey(scope, notebook.id), notebook);
  queryClient.setQueryData<Notebook[]>(listKey(scope), (current) => {
    if (!current) return current;
    return current.some((item) => item.id === notebook.id) ? current.map((item) => (item.id === notebook.id ? notebook : item)) : [notebook, ...current];
  });
}

/** Take a notebook off the home's list (deleted, or gone for this person). */
export function forgetFromList(queryClient: QueryClient, scope: Scope, notebookId: number): void {
  queryClient.setQueryData<Notebook[]>(listKey(scope), (current) => current?.filter((item) => item.id !== notebookId));
}

/** Take a deleted notebook out of both caches. */
export function forgetNotebook(queryClient: QueryClient, scope: Scope, notebookId: number): void {
  forgetFromList(queryClient, scope, notebookId);
  queryClient.removeQueries({ queryKey: detailKey(scope, notebookId) });
}

/** The notebook as the caches know it now. */
function known(queryClient: QueryClient, scope: Scope, notebookId: number): Notebook | undefined {
  return queryClient.getQueryData<Notebook>(detailKey(scope, notebookId)) ?? queryClient.getQueryData<Notebook[]>(listKey(scope))?.find((n) => n.id === notebookId);
}

/** The notebook's path on the server, for the outbox. */
const notebookPath = (notebookId: number) => route("/api/v1/notebooks/{notebook_id}", { notebook_id: notebookId });

export function notebookActions(queryClient: QueryClient, scope: Scope) {
  return {
    /** An untitled notebook with an emoji from the clock; it names itself from its first source or question. */
    async create(): Promise<Notebook> {
      const notebook = await calls.createNotebook({ title: UNTITLED, icon: defaultNotebookIcon(Date.now()) });
      storeNotebook(queryClient, scope, notebook);
      return notebook;
    },

    /** Configure chat and anything else that must reach the server now. */
    async update(notebookId: number, changes: NotebookChanges): Promise<Notebook> {
      const updated = await calls.updateNotebook(notebookId, changes);
      storeNotebook(queryClient, scope, updated);
      return updated;
    },

    /** Rename or change the emoji: the caches at once, the request through the outbox. A renamed notebook stops naming itself (title_source "user"). */
    async customize(notebookId: number, changes: Pick<NotebookChanges, "title" | "icon">): Promise<void> {
      const current = known(queryClient, scope, notebookId);
      if (current) {
        storeNotebook(queryClient, scope, { ...current, ...changes, ...(changes.title !== undefined ? { title_source: "user", title_pending: false } : {}) });
      }
      await send("PATCH", notebookPath(notebookId), changes, { key: `notebook:${notebookId}:customize`, label: changes.title !== undefined ? "Rename notebook" : "Change notebook emoji" });
    },

    /** Pin to, or take off, this person's Featured row: the caches at once, the request through the outbox. */
    async setFeatured(notebookId: number, featured: boolean): Promise<void> {
      const current = known(queryClient, scope, notebookId);
      if (current) storeNotebook(queryClient, scope, { ...current, featured });
      await send(featured ? "PUT" : "DELETE", `${notebookPath(notebookId)}/feature`, undefined, { key: `notebook:${notebookId}:feature`, label: featured ? "Pin to featured" : "Remove from featured" });
    },

    /** A copy with the settings, source links and notes, named "{title} (copy)". */
    async copy(notebook: Pick<Notebook, "id" | "title">): Promise<Notebook> {
      const copy = await calls.copyNotebook(notebook.id, copyTitle(notebook.title));
      storeNotebook(queryClient, scope, copy);
      return copy;
    },

    /** Removes the notebook, its source links and notes; the documents and chats stay. A start no longer reopens it. */
    async remove(notebookId: number): Promise<void> {
      await calls.deleteNotebook(notebookId);
      forgetNotebook(queryClient, scope, notebookId);
      await forgetLastNotebook(scope.accountId, notebookId);
    },

    /** Deletes the chats this person started in the notebook; the chat reloads. */
    async deleteChatHistory(notebookId: number): Promise<void> {
      await calls.deleteChatHistory(notebookId);
      await queryClient.invalidateQueries({ queryKey: accountKey(scope.accountId, "notebook", notebookId, "threads") });
    },
  };
}

export type NotebookActions = ReturnType<typeof notebookActions>;

/** The actions over the app's cache, for the signed-in account; null until the account is known. */
export function useNotebookActions(accountId: string | undefined): NotebookActions | null {
  const queryClient = useQueryClient();
  if (!accountId) return null;
  return notebookActions(queryClient, { accountId });
}

/** Create a notebook and open it; `creating` guards a second tap (the web's useCreateNotebook). */
export function useCreateNotebook(actions: NotebookActions | null, open: (notebook: Notebook) => void, onFailed: (error: unknown) => void) {
  const [creating, setCreating] = useState(false);
  const create = useCallback(async () => {
    if (creating || !actions) return;
    setCreating(true);
    try {
      const notebook = await actions.create();
      open(notebook);
    } catch (error) {
      onFailed(error);
    } finally {
      setCreating(false);
    }
  }, [creating, actions, open, onFailed]);
  return { create, creating };
}
