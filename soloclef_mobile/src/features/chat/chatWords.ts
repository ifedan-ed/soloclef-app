// The chat's words for what the backend names in code: a tool's name as a
// person reads it (the web's own names, lib/chat/toolWords.ts), a
// specialist's, and what an approval card has decided. One place, for the
// six languages later (the web's messages).
import type { ToolCallPart } from "../../lib/chat/parts";
import { getToolDisplayName } from "../../lib/chat/toolWords";

/** "create_automation" → "Create automation" (the web's TOOL_DISPLAY_NAMES); an unknown tool → its name in title case. */
export function toolWords(name: string): string {
  return getToolDisplayName(name);
}

/** A specialist's name as a person reads it ("knowledge_base" → "knowledge base"). */
export function specialistWords(part: ToolCallPart): string | null {
  const ctx = (part.metadata?.context ?? null) as { subagentType?: unknown } | null;
  const kind = typeof ctx?.subagentType === "string" ? ctx.subagentType : typeof part.args.subagent_type === "string" ? (part.args.subagent_type as string) : null;
  return kind ? kind.replace(/_/g, " ") : null;
}

/** Whether a tool card is an approval still waiting for a decision. */
export function waitingApproval(part: ToolCallPart): boolean {
  const r = part.result as Record<string, unknown> | undefined;
  return !!r && r.__interrupt__ === true && !r.__decided__;
}

/** What was decided on an approval card, if anything. */
export function decidedAs(part: ToolCallPart): string | null {
  const r = part.result as Record<string, unknown> | undefined;
  return r && r.__interrupt__ === true && typeof r.__decided__ === "string" ? r.__decided__ : null;
}

export const PHASE_WORDS = {
  sending: "Sending…",
  streaming: "Answer being written",
  cancelling: "Stopping…",
  detached: "Answer being written",
} as const;
