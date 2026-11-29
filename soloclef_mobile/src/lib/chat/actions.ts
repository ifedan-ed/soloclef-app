// What a chat changed (plan §2.3 "Revert an action or a whole turn; action
// log"): the thread's action log (GET /threads/{id}/actions, ACTION_LOG_PAGE_SIZE
// rows, the server's most), each row a thing a tool did that may be
// reversible; Revert one (POST /revert/{action}) or a whole turn
// (POST /revert-turn/{turn}). The matching of a tool card to its row, and
// the counts under a turn, are the web's (hooks/
// use-agent-actions-query.ts, tool-registry/fallback/use-tool-action.ts,
// components/assistant-ui/revert-turn-button.tsx).
import { checkAnswer } from "../api/answers";
import type { ApiClient } from "../api/client";
import { route, type Schemas } from "../api/typed";

export type AgentAction = Schemas["AgentActionRead"];
export type RevertTurnResponse = Schemas["RevertTurnResponse"];
export type RevertTurnActionResult = Schemas["RevertTurnActionResult"];
export type RevertResponse = { status: "ok"; message: string; new_action_id?: number | null };

/** The action log is read in one page of this many rows: 200 (the server's maximum, the web's ACTION_LOG_PAGE_SIZE). docs/limits.md, "Mirrored from the server". */
export const ACTION_LOG_PAGE_SIZE = 200;

export async function fetchActions(api: ApiClient, threadId: number): Promise<AgentAction[]> {
  // Checked against openapi.json (lib/api/answers.ts): a log without its rows is an error the sheet shows, not an empty log.
  const body = checkAnswer<Schemas["AgentActionListResponse"]>(
    "GET /api/v1/threads/{thread_id}/actions",
    await api.request(route("/api/v1/threads/{thread_id}/actions", { thread_id: threadId }, { page: 0, page_size: ACTION_LOG_PAGE_SIZE })),
  );
  return body.items;
}

export function revertAction(api: ApiClient, threadId: number, actionId: number): Promise<RevertResponse> {
  return api
    .request(route("/api/v1/threads/{thread_id}/revert/{action_id}", { thread_id: threadId, action_id: actionId }), { method: "POST" })
    .then((body) => checkAnswer<RevertResponse>("POST /api/v1/threads/{thread_id}/revert/{action_id}", body));
}

export function revertTurn(api: ApiClient, threadId: number, chatTurnId: string): Promise<RevertTurnResponse> {
  return api
    .request(route("/api/v1/threads/{thread_id}/revert-turn/{chat_turn_id}", { thread_id: threadId, chat_turn_id: chatTurnId }), { method: "POST" })
    .then((body) => checkAnswer<RevertTurnResponse>("POST /api/v1/threads/{thread_id}/revert-turn/{chat_turn_id}", body));
}

/** An action that can still be undone: reversible, not undone yet, not itself an undo, and not failed. */
export function isRevertible(a: AgentAction): boolean {
  return a.reversible && (a.reverted_by_action_id === null || a.reverted_by_action_id === undefined) && !a.is_revert_action && (a.error === null || a.error === undefined);
}

/**
 * The row behind a tool card (the web's useToolAction): by the card's id or
 * the LangChain id the server backfilled; failing both, the n-th row of the
 * same tool in the same turn, where n is the card's place among that tool's
 * cards in the message.
 */
export function actionForCard(actions: readonly AgentAction[], card: { toolCallId: string; toolName: string; langchainToolCallId?: string }, chatTurnId: string | null | undefined, positionInTurn: number): AgentAction | null {
  const direct = actions.find((a) => a.tool_call_id === card.toolCallId) ?? (card.langchainToolCallId ? actions.find((a) => a.tool_call_id === card.langchainToolCallId) : undefined);
  if (direct) return direct;
  if (!chatTurnId || positionInTurn < 0) return null;
  const sameTool = actions.filter((a) => a.chat_turn_id === chatTurnId && a.tool_name === card.toolName);
  return sameTool[positionInTurn] ?? null;
}

/** A card's place among the message's cards of the same tool (the web's positionInTurn). */
export function positionInTurn(parts: readonly { type: string; toolName?: string; toolCallId?: string }[], toolCallId: string, toolName: string): number {
  let n = -1;
  for (const part of parts) {
    if (part.type !== "tool-call" || part.toolName !== toolName) continue;
    n += 1;
    if (part.toolCallId === toolCallId) return n;
  }
  return -1;
}

/** "N reversible / M total" for a turn (the web's RevertTurnButton). */
export function turnCounts(actions: readonly AgentAction[], chatTurnId: string | null | undefined): { reversible: number; total: number } {
  if (!chatTurnId) return { reversible: 0, total: 0 };
  const own = actions.filter((a) => a.chat_turn_id === chatTurnId);
  return { reversible: own.filter(isRevertible).length, total: own.filter((a) => !a.is_revert_action).length };
}

/** Before an edit: how many messages after the edited one would go, and how many of their actions can be undone (the web's onEdit pre-flight). */
export function downstreamOfEdit(messages: readonly { dbId?: number; turnId?: string | null }[], fromMessageId: number, actions: readonly AgentAction[]): { reversible: number; total: number } {
  const at = messages.findIndex((m) => m.dbId === fromMessageId);
  if (at < 0) return { reversible: 0, total: 0 };
  const downstream = messages.slice(at + 1);
  const turns = new Set(downstream.map((m) => m.turnId).filter((t): t is string => !!t));
  const reversible = actions.filter((a) => a.chat_turn_id && turns.has(a.chat_turn_id) && isRevertible(a)).length;
  return { reversible, total: downstream.length };
}

/** The action log with one row marked reverted (the web's markActionRevertedInCache). */
export function markReverted(actions: readonly AgentAction[], actionId: number, newActionId: number | null): AgentAction[] {
  return actions.map((a) => (a.id === actionId ? { ...a, reverted_by_action_id: newActionId ?? -1 } : a));
}

/** The revert-turn summary in words (the web's toasts). */
export function revertTurnWords(r: RevertTurnResponse): { ok: boolean; text: string } {
  if (r.status === "ok") return { ok: true, text: r.reverted === 1 ? "Reverted 1 action." : `Reverted ${r.reverted} actions.` };
  const failures = (r.failed ?? 0) + r.not_reversible + (r.permission_denied ?? 0);
  return { ok: false, text: `Reverted ${r.reverted} of ${r.total}. ${failures} could not be undone.` };
}
