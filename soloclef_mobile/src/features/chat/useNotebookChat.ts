// A notebook's chat: its one running conversation, as on the web
// (the website's features/notebooks/ui/chat/notebook-chat.tsx): the latest
// thread, or a first one made when the Chat pane is shown for a notebook
// without one. Opening the notebook opens its chat engine, so a turn running
// on it (started here earlier, on the website or another phone) shows in the
// working strip on every pane, with Stop. The chat's last 100 messages are
// kept on the phone (keptChat.ts) and shown at once, offline too.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

import { calls } from "../../lib/api/instance";
import { accountKey } from "../../lib/api/queryKeys";
import { isRunning, type ChatEngine } from "../../lib/chat/engine";
import type { ChatMessage } from "../../lib/chat/parts";
import { chatFor, onChatTitle } from "./chatStore";
import { keptMessages } from "./keptChat";

type Scope = { accountId: string | undefined; notebookId: number };

export function useNotebookChat({ accountId, notebookId }: Scope, { create }: { create: boolean }) {
  const queryClient = useQueryClient();
  const ready = !!accountId;
  const key = accountKey(accountId ?? "-", "notebook", notebookId, "threads");
  const threads = useQuery({ queryKey: key, queryFn: () => calls.notebookThreads(notebookId), enabled: ready });
  const creating = useRef(false);
  const [createFailed, setCreateFailed] = useState(false);
  const threadId = threads.data?.[0]?.id ?? null;

  useEffect(() => {
    if (!ready || !create || !threads.data || threads.data.length > 0 || creating.current) return;
    creating.current = true;
    calls
      .createNotebookThread(notebookId)
      .then((t) => queryClient.setQueryData(key, [t]))
      .catch(() => setCreateFailed(true))
      .finally(() => {
        creating.current = false;
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs when the list or the pane changes
  }, [ready, create, threads.data, notebookId]);

  const engine: ChatEngine | null = ready && threadId ? chatFor(threadId, { notebookId }) : null;

  // The kept copy first (before the read below), then kept again each time the chat settles.
  useEffect(() => {
    if (!engine || !ready) return;
    const keptKey = accountKey(accountId!, "notebook", notebookId, "chat-kept", engine.threadId);
    const kept = queryClient.getQueryData<ChatMessage[]>(keptKey);
    if (kept?.length) engine.prime(kept);
    let last: readonly ChatMessage[] | null = null;
    const keep = () => {
      const s = engine.getState();
      if (!s.loaded || isRunning(s) || s.messages === last) return;
      last = s.messages;
      const rows = keptMessages(s.messages);
      if (rows.length) queryClient.setQueryData(keptKey, rows);
    };
    keep();
    return engine.subscribe(keep);
  }, [engine, ready, accountId, notebookId, queryClient]);

  useEffect(() => {
    if (engine) void engine.open();
  }, [engine]);

  // The chat named itself: the notebook may have been named with it (an untitled notebook names itself).
  useEffect(
    () =>
      onChatTitle((id) => {
        if (id !== threadId) return;
        void queryClient.invalidateQueries({ queryKey: accountKey(accountId ?? "-", "notebook", notebookId) });
        void queryClient.invalidateQueries({ queryKey: accountKey(accountId ?? "-", "notebooks") });
      }),
    [queryClient, threadId, accountId, notebookId],
  );

  return { engine, threadId, loading: threads.isPending, failed: createFailed || !!threads.error };
}
