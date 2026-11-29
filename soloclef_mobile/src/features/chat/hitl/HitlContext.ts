// How an approval card reaches the chat (plan §2.3 "Approvals"): the pane
// holds the decisions staged so far (lib/chat/hitl.ts decisionsFor) and
// sends them all at once when every pending card has one, as the web's
// hitl-decision bridge does; a card only says what was decided on which
// action. One context for the whole pane; the cards read it.
import { createContext, useContext } from "react";

import type { HitlDecision } from "../../../lib/chat/hitl";
import type { ResumeDecision } from "../../../lib/chat/request";

export type HitlApi = {
  /** The chat the approvals belong to: a card that shows what a call will change asks the server by it (nextcloud/changePreview.ts). */
  threadId: number | null;
  /** A decision on one tool card (by its id). */
  decide: (toolCallId: string, decision: HitlDecision) => void;
  /** A structured question's whole answer (or Skip), by its interrupt id. */
  respond: (interruptId: string, response: ResumeDecision) => void;
  /** What was staged for a card, if anything (a bundle revisited with Prev). */
  staged: (toolCallId: string) => HitlDecision | undefined;
  /** The decisions are on their way (/resume): the cards wait. */
  submitting: boolean;
  /** The edit page of a card (title, content, extra fields): the sheet opens with these. */
  openEdit: (edit: HitlEdit) => void;
};

export type HitlEditField = { key: string; label: string; value: string; type: "text" | "email" | "textarea" };

export type HitlEdit = {
  title: string;
  content: string;
  toolName: string;
  extraFields?: HitlEditField[];
  onSave: (title: string, content: string, extraFieldValues?: Record<string, string>) => void;
};

export const HitlContext = createContext<HitlApi | null>(null);

export function useHitl(): HitlApi | null {
  return useContext(HitlContext);
}
