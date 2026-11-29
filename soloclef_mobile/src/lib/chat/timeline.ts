// How an answer's parts are laid out (plan §2.3 "Steps timeline"): the web's
// grouping (the website's features/chat-messages/timeline/grouping.ts and
// presentation.ts), copied rule for rule; tests/web/chat.test.ts runs
// the web's file against this one on the golden streams.
//
// - A run of tool calls that are not "body tools" (and the reasoning
//   between them) is one trace segment: one line naming the step it is on
//   ("Searched your sources", with that step's icon; currentTraceStep), which
//   opens to the steps and reasoning in it only when tapped. The last
//   segment is the live one: it carries the turn's running clock.
// - A body tool (a saved artifact, a figure, the pages read, an email or an
//   automation drafted, the sources added, an older chat's generated image,
//   a video job, an old podcast or report) is a card of its own, in place.
// - Text parts are drawn in place as Markdown.
// - A turn with no trace gets one header all the same: "Working" while it
//   runs, "Responded" once it has answered.
import { readAddSources } from "./addSources";
import { parseFigureCard } from "./figures";
import { draftIdOf, DRAFT_EMAIL_TOOL } from "./mailDraftCard";
import { NEXTCLOUD_PIM_TOOLS, parseNextcloudCard } from "./nextcloudCard";
import { parsePageReaderCard, readsPages } from "./pageReader";
import { extractActivityJournal, type ActivityData, type ActivityJournal, type ActivityStatus, type ActivityTimingData } from "./activities";

export interface TracePartLike {
  type?: unknown;
  data?: unknown;
  text?: unknown;
  code?: unknown;
  toolName?: unknown;
  toolCallId?: unknown;
  result?: unknown;
  metadata?: unknown;
}

export type TurnHeaderPhase = "spellweaving" | "responded";

export const LIVE_TURN_SEGMENT_KEY = "live-turn-segment";

export type TurnRenderItem =
  | { kind: "segment"; key: string; segmentId: string | null; indices: readonly number[]; phase: TurnHeaderPhase | null; live: boolean }
  | { kind: "text" | "body-tool"; key: string; index: number };

/**
 * Tools drawn as cards in the answer's body (the web's BODY_TOOLS in
 * assistant-message.tsx): what the answer made (a saved artifact, a video
 * job, an older chat's picture, podcast or report), a figure drawn in it,
 * the pages it read, an email it drafted, an automation it drafted and the
 * sources it added. The figure, the pages, the email and the sources are
 * cards only once their call has ended with one (isBodyTool); before that,
 * or when it failed, they are steps.
 * generate_image stays for older chats' saved pictures.
 */
export const BODY_TOOL_NAMES: ReadonlySet<string> = new Set([
  "save_artifact",
  "generate_report",
  "generate_resume",
  "generate_podcast",
  "enqueue_deliverable_job",
  "display_image",
  "generate_image",
  "draw_figure",
  "web_crawl",
  "browse_page",
  "draft_email",
  "create_automation",
  "add_sources",
  // What the chat read or changed in the person's Nextcloud contacts,
  // calendars and notes: names and times only (lib/chat/nextcloudCard.ts).
  ...NEXTCLOUD_PIM_TOOLS,
]);

export function buildActivityLookup(parts: readonly TracePartLike[]): ActivityJournal {
  return extractActivityJournal(parts);
}

export function getToolActivityId(part: TracePartLike): string | null {
  if (part.type !== "tool-call" || typeof part.metadata !== "object" || part.metadata === null) return null;
  const activityId = (part.metadata as Record<string, unknown>).activityId;
  return typeof activityId === "string" && activityId.length > 0 ? activityId : null;
}

export function isBodyTool(part: TracePartLike, bodyToolNames: ReadonlySet<string> = BODY_TOOL_NAMES): boolean {
  if (part.type !== "tool-call" || typeof part.toolName !== "string" || !bodyToolNames.has(part.toolName)) return false;
  // The page readers, a drafted email, a figure and the sources added have a
  // card only for a finished call that reads back as one. Waiting for
  // approval, running, or failed as a whole, each is a step in the trace
  // like any other process tool (the web's grouping.ts, rule for rule).
  if (readsPages(part.toolName)) return parsePageReaderCard(part.result) !== null;
  if (part.toolName === DRAFT_EMAIL_TOOL) return draftIdOf(part.result) !== null;
  if (part.toolName === "draw_figure") return parseFigureCard(part.result) !== null;
  if (part.toolName === "add_sources") return (readAddSources(part.result)?.items.length ?? 0) > 0;
  // A Nextcloud contact, event or note has its card once the call ended
  // with one; waiting for approval, running or failed, it is a step.
  if (NEXTCLOUD_PIM_TOOLS.has(part.toolName)) return parseNextcloudCard(part.result) !== null;
  if (part.toolName !== "save_artifact") return true;
  if (typeof part.result !== "object" || part.result === null) return false;
  const result = part.result as Record<string, unknown>;
  return result.status === "saved" && typeof result.artifact_id === "number" && Number.isFinite(result.artifact_id);
}

function getNoTraceTurnHeaderPhase({ parts, bodyToolNames, threadRunning, timingStatus }: { parts: readonly TracePartLike[]; bodyToolNames: ReadonlySet<string>; threadRunning: boolean; timingStatus?: ActivityTimingData["status"] }): TurnHeaderPhase | null {
  if (threadRunning) return "spellweaving";
  if (timingStatus !== "completed") return null;
  const failed = parts.some((part) => part.type === "status" && (part.code === "error" || part.code === "cancelled" || part.code === "no_response"));
  if (failed) return null;
  const hasVisibleOutput = parts.some((part) => (part.type === "text" && typeof part.text === "string" && part.text.trim().length > 0) || isBodyTool(part, bodyToolNames));
  return hasVisibleOutput ? "responded" : null;
}

function traceSegmentId(parts: readonly TracePartLike[], firstIndex: number): string {
  const firstPart = parts[firstIndex];
  if (firstPart?.type === "tool-call" && typeof firstPart.toolCallId === "string") return `trace:${firstPart.toolCallId}`;
  return `trace:${firstIndex}`;
}

function partKey(part: TracePartLike, index: number): string {
  return part.type === "tool-call" && typeof part.toolCallId === "string" ? `part:${part.toolCallId}` : `part:${index}`;
}

/** The one list of things a turn draws, in order (the web's buildTurnRenderItems). */
export function buildTurnRenderItems({ parts, bodyToolNames = BODY_TOOL_NAMES, showReasoning = true, threadRunning, timingStatus }: { parts: readonly TracePartLike[]; bodyToolNames?: ReadonlySet<string>; showReasoning?: boolean; threadRunning: boolean; timingStatus?: ActivityTimingData["status"] }): readonly TurnRenderItem[] {
  const items: TurnRenderItem[] = [];
  let traceIndices: number[] = [];
  const flushTrace = () => {
    if (traceIndices.length === 0) return;
    const segmentId = traceSegmentId(parts, traceIndices[0]);
    items.push({ kind: "segment", key: segmentId, segmentId, indices: traceIndices, phase: null, live: false });
    traceIndices = [];
  };
  for (let index = 0; index < parts.length; index += 1) {
    const part = parts[index];
    const isTrace = (part.type === "reasoning" && showReasoning) || (part.type === "tool-call" && !isBodyTool(part, bodyToolNames));
    if (isTrace) {
      traceIndices.push(index);
      continue;
    }
    flushTrace();
    if (part.type === "text") items.push({ kind: "text", key: partKey(part, index), index });
    else if (isBodyTool(part, bodyToolNames)) items.push({ kind: "body-tool", key: partKey(part, index), index });
  }
  flushTrace();
  let lastTraceItemIndex = -1;
  for (let i = items.length - 1; i >= 0; i -= 1) {
    if (items[i].kind === "segment") {
      lastTraceItemIndex = i;
      break;
    }
  }
  if (lastTraceItemIndex >= 0) {
    const lastTrace = items[lastTraceItemIndex];
    if (lastTrace.kind === "segment") items[lastTraceItemIndex] = { ...lastTrace, key: LIVE_TURN_SEGMENT_KEY, live: true };
    return items;
  }
  const phase = getNoTraceTurnHeaderPhase({ parts, bodyToolNames, threadRunning, timingStatus });
  if (phase) items.unshift({ kind: "segment", key: LIVE_TURN_SEGMENT_KEY, segmentId: null, indices: [], phase, live: true });
  return items;
}

/** Where each step first appears, so a tool relayed twice is drawn once. */
export function firstToolIndexByActivityId(parts: readonly TracePartLike[]): ReadonlyMap<string, number> {
  const result = new Map<string, number>();
  for (let index = 0; index < parts.length; index += 1) {
    const activityId = getToolActivityId(parts[index]);
    if (activityId && !result.has(activityId)) result.set(activityId, index);
  }
  return result;
}

export function getTraceLeafKind({ part, index, activities, firstActivityIndices, showReasoning = true }: { part: TracePartLike; index: number; activities: ReadonlyMap<string, ActivityData>; firstActivityIndices: ReadonlyMap<string, number>; showReasoning?: boolean }): "reasoning" | "activity" | null {
  if (part.type === "reasoning") return showReasoning && typeof part.text === "string" && part.text.length > 0 ? "reasoning" : null;
  if (part.type !== "tool-call") return null;
  const activityId = getToolActivityId(part);
  return activityId && activities.has(activityId) && firstActivityIndices.get(activityId) === index ? "activity" : null;
}

export function hasExpandableTraceDetails({ parts, indices, activities, firstActivityIndices, showReasoning = true }: { parts: readonly TracePartLike[]; indices: readonly number[]; activities: ReadonlyMap<string, ActivityData>; firstActivityIndices: ReadonlyMap<string, number>; showReasoning?: boolean }): boolean {
  for (const index of indices) {
    if (getTraceLeafKind({ part: parts[index], index, activities, firstActivityIndices, showReasoning }) !== null) return true;
  }
  return false;
}

/** A step as shown: a step still "running" after the turn ended is "interrupted"; a running step shows its progress title (the web's getActivityPresentation). */
export function getActivityPresentation(activity: ActivityData, threadRunning: boolean): { status: ActivityStatus; title: string } {
  const status = activity.status === "running" && !threadRunning ? "interrupted" : activity.status;
  return { status, title: status === "running" && activity.progressTitle ? activity.progressTitle : activity.title };
}

/**
 * The step a segment's one line names (the web's current-step.ts, held to it
 * by tests/web/chat.test.ts; 2026-10-10: one line that changes as the
 * answer works, instead of a list that grows a row per step, for every kind
 * of answer). Each new step replaces the one before it on that line; the
 * segment's steps are listed only when the line is opened.
 *
 * - `reasoning`: the model's reasoning, while it is being written and is the
 *   segment's last step.
 * - `activity`: otherwise the segment's latest tool step (its title and its
 *   icon), which is what the line has always said.
 * - null: nothing to name; the line says its phase or summary instead.
 */
export type CurrentTraceStep = { kind: "reasoning" } | { kind: "activity"; activity: ActivityData };

export function currentTraceStep({ parts, indices, activities, firstActivityIndices, showReasoning = true, threadRunning, isPartRunning }: { parts: readonly TracePartLike[]; indices: readonly number[]; activities: ReadonlyMap<string, ActivityData>; firstActivityIndices: ReadonlyMap<string, number>; showReasoning?: boolean; threadRunning: boolean; isPartRunning: (index: number) => boolean }): CurrentTraceStep | null {
  for (let at = indices.length - 1; at >= 0; at -= 1) {
    const index = indices[at];
    const kind = getTraceLeafKind({ part: parts[index], index, activities, firstActivityIndices, showReasoning });
    if (kind === null) continue;
    if (kind === "reasoning" && threadRunning && isPartRunning(index)) return { kind: "reasoning" };
    break;
  }
  for (let at = indices.length - 1; at >= 0; at -= 1) {
    const activityId = getToolActivityId(parts[indices[at]]);
    const activity = activityId ? activities.get(activityId) : undefined;
    if (activity) return { kind: "activity", activity };
  }
  return null;
}

/** What a segment's one line says (the web's TurnSegment): the step it is on (current step above), or the phase's word. */
export function segmentLabel({ hasTrace, active, latestActivityTitle, reasoning = false, phase }: { hasTrace: boolean; active: boolean; latestActivityTitle?: string; reasoning?: boolean; phase: TurnHeaderPhase | null }): string {
  if (hasTrace && reasoning) return "Reasoning…";
  if (hasTrace) return latestActivityTitle ?? (active ? "Working" : "Reasoned through the request");
  return phase === "spellweaving" ? "Working" : "Responded";
}

/** The steps a segment holds, in order. */
export function segmentActivities(parts: readonly TracePartLike[], indices: readonly number[], activities: ReadonlyMap<string, ActivityData>): ActivityData[] {
  return indices.flatMap((index) => {
    const activityId = getToolActivityId(parts[index]);
    const activity = activityId ? activities.get(activityId) : undefined;
    return activity ? [activity] : [];
  });
}
