// Every event the chat stream can carry, and what the phone does with it:
// each is handled, or ignored with a reason, on purpose. The turn builder
// (turnBuilder.ts) has a case for every name in HANDLED;
// tests/turn-builder.test.ts checks that.

/** What each handled event feeds (turnBuilder.ts). */
export const HANDLED = {
  // The message's frame: opens and closes the turn.
  start: "lifecycle",
  "start-step": "lifecycle",
  "finish-step": "lifecycle",
  finish: "lifecycle",
  // The answer's text and the model's reasoning.
  "text-start": "text",
  "text-delta": "text",
  "text-end": "text",
  "reasoning-start": "reasoning",
  "reasoning-delta": "reasoning",
  "reasoning-end": "reasoning",
  // Tool cards.
  "tool-input-start": "tool",
  "tool-input-delta": "tool",
  "tool-input-available": "tool",
  "tool-output-available": "tool",
  // Citations and files the answer points at (older flows; kept on the message).
  "source-url": "source",
  "source-document": "source",
  file: "source",
  // The step list and its running clock.
  "data-activity": "steps",
  "data-activity-timing": "steps",
  // The saved form of the step list; a stream never sends it today, but a
  // saved row has it and the builder accepts it the same way.
  "data-activities": "steps",
  // Sub-agent lanes (the specialist a `task` call ran).
  "data-subagent-start": "steps",
  "data-subagent-finish": "steps",
  "data-subagent-error": "steps",
  // The turn's identity and state.
  "data-turn-info": "turn",
  "data-turn-status": "turn",
  "data-user-message-id": "turn",
  "data-assistant-message-id": "turn",
  "data-token-usage": "turn",
  // The notebook's chat named itself.
  "data-thread-title-update": "thread",
  // Approvals: the turn pauses until Approve, Edit or Reject (/resume).
  "data-interrupt-request": "approval",
  // What this chat changed (the action log, Revert), and documents it made.
  "data-action-log": "actions",
  "data-action-log-updated": "actions",
  "data-revert-results": "actions",
  "data-documents-updated": "actions",
  // Follow-up questions, and the backend's one-line notes on a step.
  "data-further-questions": "extras",
  "data-terminal-info": "extras",
  // The turn ended with an error: the server's sentence is shown.
  error: "error",
} as const;

/** Events the backend can send that the phone never acts on, each with its reason. */
export const IGNORED: Record<string, string> = {
  "data-anon-quota": "Only the signed-out public chat (anonymous_chat_routes) sends it; the app always signs in.",
};

export type HandledEvent = keyof typeof HANDLED;

export function isHandled(type: unknown): type is HandledEvent {
  return typeof type === "string" && Object.prototype.hasOwnProperty.call(HANDLED, type);
}

/**
 * The comment frame the server sends while a turn is silent
 * (soloclef_agent/uistream/keepalive.go).
 */
export const KEEPALIVE_FRAME = ": keepalive\n\n";
