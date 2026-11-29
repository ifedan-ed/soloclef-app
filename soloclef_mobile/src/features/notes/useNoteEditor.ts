// The note editor's state: the note from the server (or the saved cache,
// offline), the phone's draft, the text being edited, and where it is
// (noteSave.ts's saveLine). See noteSave.ts for when and how it is saved.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

import { setBusy } from "../../lib/busy/busy";
import { useOnline } from "../../lib/net/net";
import { CONFLICT, dismissRefused, flush, isTroubled, isWaiting, onChange as onOutboxChange, onSent, retryRefused } from "../../lib/outbox/outbox";
import { useRefused } from "../sync/useRefused";
import { openNote, type OpenedNote } from "./noteApi";
import { readDraft, removeDraft, writeDraft, DRAFT_SAVE_MS } from "./noteDrafts";
import { noteQueryKey } from "./noteQueries";
import { noteKey, type NoteRef } from "./noteRef";
import { AUTOSAVE_MS, queueSave, saveLine, sentText } from "./noteSave";

export { noteQueryKey } from "./noteQueries";

type Text = { title: string; content: string };

export function useNoteEditor(accountId: string | undefined, ref: NoteRef | null) {
  const client = useQueryClient();
  const online = useOnline();
  const key = ref ? noteKey(ref) : "";
  const queryKey = noteQueryKey(accountId ?? "-", ref ?? { id: 0 });
  const opened = useQuery({ queryKey, queryFn: () => openNote(ref!), enabled: !!accountId && !!ref });

  const [text, setTextState] = useState<Text | null>(null);
  const [confirmed, setConfirmedState] = useState<Text | null>(null);
  const confirmedRef = useRef<Text | null>(null);
  const setConfirmed = useCallback((next: Text) => {
    confirmedRef.current = next;
    setConfirmedState(next);
  }, []);
  const queued = useSyncExternalStore(onOutboxChange, () => !!key && isWaiting(key), () => false);
  const troubled = useSyncExternalStore(onOutboxChange, isTroubled, () => false);
  // A refusal of this note's save stays in the outbox's list (More → Not saved); here it shows until acted on.
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const refusal = useRefused().find((r) => r.key === key && !hidden.has(r.id)) ?? null;
  const hide = (id: string) => setHidden((prev) => new Set([...prev, id]));
  // The server's version the current edits start from, and whether a save of this session has landed.
  const base = useRef("");
  const landed = useRef(false);
  const draftTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef<Text | null>(null);
  const started = useRef(false);

  // First: the draft on the phone if there is one, else the note as the server (or the cache) has it.
  useEffect(() => {
    if (!accountId || !ref || started.current || !opened.data) return;
    let live = true;
    readDraft(accountId, ref).then((draft) => {
      if (!live || started.current || !opened.data) return;
      started.current = true;
      const server = { title: opened.data.title, content: opened.data.content };
      setConfirmed(server);
      if (draft && (draft.content !== server.content || draft.title !== server.title)) {
        base.current = draft.base;
        latest.current = { title: draft.title, content: draft.content };
        setTextState(latest.current);
      } else {
        base.current = opened.data.updatedAt;
        latest.current = server;
        setTextState(server);
        if (draft) void removeDraft(accountId, ref);
      }
    });
    return () => {
      live = false;
    };
  }, [accountId, ref, opened.data, setConfirmed]);

  // A newer version from the server while nothing is edited here: show it.
  useEffect(() => {
    const data = opened.data;
    if (!started.current || !data || !latest.current || !confirmed) return;
    const untouched = latest.current.content === confirmed.content && latest.current.title === confirmed.title;
    if (untouched && !isWaiting(key) && data.updatedAt !== base.current && (data.content !== confirmed.content || data.title !== confirmed.title)) {
      base.current = data.updatedAt;
      const server = { title: data.title, content: data.content };
      latest.current = server;
      setConfirmed(server);
      setTextState(server);
    }
  }, [opened.data, confirmed, key, setConfirmed]);

  // The outbox: a save of this note landed.
  useEffect(() => {
    if (!key) return;
    const offSent = onSent((s) => {
      if (s.key !== key) return;
      landed.current = true;
      const words = sentText(s.body);
      const at = (s.response as { updated_at?: unknown } | null)?.updated_at;
      if (typeof at === "string") base.current = at;
      const prev = confirmedRef.current;
      const next = { title: words.title ?? prev?.title ?? "", content: words.content ?? prev?.content ?? "" };
      confirmedRef.current = next;
      setConfirmed(next);
      client.setQueryData<OpenedNote>(queryKey, (old) => (old ? { ...old, ...next, updatedAt: base.current || old.updatedAt } : old));
      if (accountId && ref && latest.current && latest.current.content === next.content && latest.current.title.trim() === next.title.trim()) void removeDraft(accountId, ref);
    });
    return offSent;
    // queryKey is derived from ref and accountId.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, accountId, ref, client, setConfirmed]);

  const dirty = !!text && !!confirmed && (text.content !== confirmed.content || text.title.trim() !== confirmed.title.trim());

  const save = useCallback(() => {
    if (!ref || !latest.current) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = null;
    void queueSave(ref, latest.current.title, latest.current.content, { base: base.current, checked: !landed.current });
  }, [ref]);

  const keepDraft = useCallback(() => {
    if (!accountId || !ref || !latest.current) return;
    if (draftTimer.current) clearTimeout(draftTimer.current);
    draftTimer.current = null;
    void writeDraft(accountId, ref, { ...latest.current, base: base.current, at: Date.now() });
  }, [accountId, ref]);

  const edit = useCallback(
    (next: Partial<Text>) => {
      if (!latest.current) return;
      latest.current = { ...latest.current, ...next };
      setTextState(latest.current);
      if (draftTimer.current) clearTimeout(draftTimer.current);
      draftTimer.current = setTimeout(keepDraft, DRAFT_SAVE_MS);
      // Every note saves itself a moment after the typing stops, as the website's do.
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(save, AUTOSAVE_MS);
    },
    [keepDraft, save],
  );

  // Leaving the page (or another note opening in it): the draft now, and the save now.
  useEffect(
    () => () => {
      if (draftTimer.current) keepDraft();
      if (saveTimer.current) save();
    },
    [keepDraft, save],
  );

  // Unsaved words make the app "busy": no over-the-air restart under them.
  useEffect(() => {
    if (!key) return;
    setBusy(`note:${key}`, dirty || queued);
    return () => setBusy(`note:${key}`, false);
  }, [key, dirty, queued]);

  const keepMine = () => {
    if (!refusal) return;
    landed.current = true;
    void retryRefused(refusal.id);
  };

  const takeTheirs = useCallback(async () => {
    if (!ref || !accountId) return;
    // Their version comes in; mine stays in the refused list (More → Not saved) to copy from.
    if (refusal) hide(refusal.id);
    const fresh = await client.fetchQuery({ queryKey, queryFn: () => openNote(ref), staleTime: 0 });
    base.current = fresh.updatedAt;
    landed.current = false;
    const server = { title: fresh.title, content: fresh.content };
    latest.current = server;
    setConfirmed(server);
    setTextState(server);
    await removeDraft(accountId, ref);
    // queryKey is derived from ref and accountId.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref, accountId, client, setConfirmed, refusal]);

  const dismiss = () => {
    if (refusal) void dismissRefused(refusal.id);
  };

  const line = saveLine({
    autosave: true,
    dirty,
    queued,
    online,
    troubled,
    refusal: refusal ? { status: refusal.status, reason: refusal.reason } : null,
    conflictStatus: CONFLICT,
  });

  return {
    opened,
    ready: !!text,
    title: text?.title ?? "",
    content: text?.content ?? "",
    dirty,
    queued,
    refusal,
    line,
    edit,
    saveNow: () => {
      save();
      keepDraft();
      void flush();
    },
    /** Unsaved words sent now and waited for: before an action that files the note elsewhere or deletes it. */
    flushNow: async () => {
      if (dirty) {
        save();
        keepDraft();
      }
      await flush();
    },
    keepMine,
    takeTheirs,
    dismiss,
  };
}
