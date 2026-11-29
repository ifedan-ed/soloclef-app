// One draft card's state: the stored draft and its go-ahead, fetched from
// the server, the person's ticks on its unusual points, and the three things
// they can do with it: send, edit (save) and discard (the web's
// hooks/use-mail-draft.ts and use-unusual-ticks.ts, as one hook).
//
// Nothing here sends on its own. The draft is fetched when the card mounts,
// which asks for a go-ahead and never a send; send() runs only from a press,
// refuses while a request is in flight, and every refusal ends with the
// draft shown again for the person to check, with no retry made for them.
// An edit (save) is saved only over exactly the content the editor was
// opened on, and answers with a new go-ahead for the edited draft, so Send
// then sends what the card shows after the edit.
import { useCallback, useEffect, useRef, useState } from "react";

import { editRefusal, sendRefusal } from "./draftWords";
import { keptFiles } from "./keptFiles";
import { type DraftAddress, mailDraftsApi, type MailDraftView } from "./mailDraftsApi";

export type DraftNotice = { message: string; tone: "info" | "error" };

/** What the editor saves: the fields as they should now be, and the files taken off (by keptFiles' key). */
export type DraftFields = { to: DraftAddress[]; cc: DraftAddress[]; bcc: DraftAddress[]; subject: string; body: string; removedFiles: ReadonlySet<string> };

/**
 * How a save ended, for the editor: saved (close it), editing (keep it open
 * with the person's text, saying why), or closed (the draft can no longer be
 * edited; the card says why).
 */
export type SaveResult = { outcome: "saved" | "closed" } | { outcome: "editing"; message: string };

/** How a press ended the draft: sent, or discarded. */
export type SettledOutcome = "sent" | "discarded";

type State =
  | { phase: "loading" }
  | { phase: "unavailable" }
  | { phase: "ready"; view: MailDraftView; busy: "send" | "save" | "discard" | null; notice: DraftNotice | null };

export function useMailDraft(draftId: string, onSettled?: (outcome: SettledOutcome) => void) {
  const [state, setState] = useState<State>({ phase: "loading" });
  // The ticks belong to one go-ahead: a new one (after a refusal) starts
  // with none ticked, because what was ticked was what that one listed.
  const [ticks, setTicks] = useState<{ token: string; codes: ReadonlySet<string> }>({ token: "", codes: new Set() });
  // A ref as well as state: two presses inside one render would both see
  // the old state, and only one may reach the server.
  const inFlight = useRef(false);

  const load = useCallback(
    async (notice: DraftNotice | null) => {
      try {
        const view = await mailDraftsApi.confirm(draftId);
        setState({ phase: "ready", view, busy: null, notice });
      } catch {
        setState({ phase: "unavailable" });
      }
    },
    [draftId],
  );

  // The first read, in the promise's callbacks (an effect subscribes; it
  // does not set state as it runs). A card that went away before the answer
  // came keeps nothing of it.
  useEffect(() => {
    let live = true;
    mailDraftsApi.confirm(draftId).then(
      (view) => live && setState({ phase: "ready", view, busy: null, notice: null }),
      () => live && setState({ phase: "unavailable" }),
    );
    return () => {
      live = false;
    };
  }, [draftId]);

  // The editor is a sheet (MailDraftEditSheet), drawn apart from this card and
  // given save() when it opens: save reads the draft as it is now through
  // this ref, never the view the sheet was opened over, so a save after a
  // refusal is made over the draft that refusal showed.
  const latest = useRef(state);
  useEffect(() => {
    latest.current = state;
  }, [state]);

  const confirmation = state.phase === "ready" ? state.view.confirmation : null;
  const token = confirmation?.token ?? "";
  const ticked = ticks.token === token ? ticks.codes : new Set<string>();
  const points = confirmation?.unusual ?? [];
  const allTicked = points.every((point) => ticked.has(point.code));

  const toggle = (code: string, on: boolean) =>
    setTicks((previous) => {
      const next = new Set(previous.token === token ? previous.codes : []);
      if (on) next.add(code);
      else next.delete(code);
      return { token, codes: next };
    });

  const send = async () => {
    if (inFlight.current || state.phase !== "ready" || !state.view.confirmation || !allTicked) return;
    const { view } = state;
    const go = state.view.confirmation;
    inFlight.current = true;
    setState({ ...state, busy: "send", notice: null });
    try {
      const sent = await mailDraftsApi.send(view.draft.id, go, [...ticked]);
      setState({ phase: "ready", view: sent, busy: null, notice: null });
      if (sent.draft.status === "sent") onSettled?.("sent");
    } catch (error) {
      const refusal = sendRefusal(error);
      const notice: DraftNotice = { message: refusal.message, tone: refusal.next === "reconfirm" ? "info" : "error" };
      if (refusal.next === "stay") setState({ phase: "ready", view, busy: null, notice });
      // What the server holds now, with a new go-ahead when it can still be sent.
      else await load(notice);
    } finally {
      inFlight.current = false;
    }
  };

  const discard = async () => {
    if (inFlight.current || state.phase !== "ready") return;
    inFlight.current = true;
    setState({ ...state, busy: "discard", notice: null });
    try {
      const discarded = await mailDraftsApi.discard(state.view.draft.id);
      setState({ phase: "ready", view: discarded, busy: null, notice: null });
      if (discarded.draft.status === "discarded") onSettled?.("discarded");
    } catch {
      setState({ ...state, busy: null, notice: { message: "Couldn't discard the draft. Try again.", tone: "error" } });
    } finally {
      inFlight.current = false;
    }
  };

  const save = async (fields: DraftFields): Promise<SaveResult> => {
    const now = latest.current;
    if (inFlight.current || now.phase !== "ready" || !now.view.draft.content_hash) return { outcome: "editing", message: "Couldn't save your changes. Try again." };
    const { view } = now;
    inFlight.current = true;
    setState({ ...now, busy: "save", notice: null });
    try {
      const saved = await mailDraftsApi.edit(view.draft.id, {
        content_hash: view.draft.content_hash ?? "",
        to: fields.to,
        cc: fields.cc,
        bcc: fields.bcc,
        subject: fields.subject,
        body: fields.body,
        // Positions in the draft as it is now: a removal names the file, not where it was.
        keep_attachments: keptFiles(view.draft.attachments, fields.removedFiles).map(({ index }) => index),
      });
      setState({ phase: "ready", view: saved, busy: null, notice: null });
      return { outcome: "saved" };
    } catch (error) {
      const refusal = editRefusal(error);
      if (refusal.next === "stay") {
        setState({ phase: "ready", view, busy: null, notice: null });
        return { outcome: "editing", message: refusal.message };
      }
      // The draft as the server holds it now; a rebase keeps the editor, with
      // the person's text, over that newer content, and the card says why too.
      await load({ message: refusal.message, tone: refusal.next === "rebase" ? "info" : "error" });
      return refusal.next === "rebase" ? { outcome: "editing", message: refusal.message } : { outcome: "closed" };
    } finally {
      inFlight.current = false;
    }
  };

  return { state, points, ticked, allTicked, toggle, send, save, discard };
}
