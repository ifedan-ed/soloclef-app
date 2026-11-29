// An answer's parts in order (plan §2.3 "Steps timeline with a running
// clock"): the web's InterleavedMessageParts, drawn natively. A trace
// segment is one line (the step it is on, with its icon, replacing the step
// before it as the answer works; the turn's clock on the live one) that
// opens to its steps (icon, title, state) and the model's reasoning
// (collapsed text) only when tapped, live or reloaded; a body tool is its card; text is
// Markdown; an open approval sits after the segment or card it belongs to,
// and one that matches no card at the end. "Interrupted" is a step still
// running when the turn is over. The clock ticks on the shared 1 s clock.
// A finished tool in a segment is its step line (the web's), with a card
// only where the card gives more (toolWords.ts showsCardInTrace).
// While the answer works, a screen reader is told the line's step once the
// line has stayed on it 1.5 s (lib/chat/settledAnnouncer.ts), never each
// change, never the clock.
import { memo, useEffect, useMemo, useState, type ReactNode } from "react";
import { AccessibilityInfo, Pressable, View } from "react-native";

import type { AgentAction } from "../../../lib/chat/actions";
import { actionForCard, positionInTurn } from "../../../lib/chat/actions";
import type { ActivityData } from "../../../lib/chat/activities";
import { isStructuredQuestion, type PendingLike } from "../../../lib/chat/hitl";
import { answerText, answerTexts, elapsedMs, stepsOf, type ChatMessage, type ContentPart, type ToolCallPart } from "../../../lib/chat/parts";
import { settledAnnouncer } from "../../../lib/chat/settledAnnouncer";
import { answerNumbers } from "../../../lib/render/answerPlain";
import type { CitationToken } from "../../../lib/render/citations";
import { buildActivityLookup, buildTurnRenderItems, currentTraceStep, firstToolIndexByActivityId, getTraceLeafKind, hasExpandableTraceDetails, segmentActivities, segmentLabel, type TurnRenderItem } from "../../../lib/chat/timeline";
import { integrationWords, showsCardInTrace } from "../../../lib/chat/toolWords";
import { formatElapsed, useSecondClock } from "../../../lib/clock/secondClock";
import { Icon } from "../../../ui/Icon";
import { Markdown } from "../../../ui/markdown/Markdown";
import { Text } from "../../../ui/Text";
import { makeStyles, useTheme } from "../../../ui/theme/ThemeProvider";
import { radius, space } from "../../../ui/theme/tokens";
import { ApprovalCard, isOpenApproval } from "../hitl/ApprovalCard";
import { ToolCard } from "../tools/ToolCard";
import { REASONING_ICON, stepLook, type StepTone } from "./stepLook";

export type TimelineProps = {
  message: ChatMessage;
  /** This is the answer of the turn running now. */
  running: boolean;
  /** When the running turn started (epoch ms), for the clock. */
  startedAt: number | null;
  /** The approvals the turn waits on, matched to this answer's cards. */
  pending: readonly PendingLike[];
  /** The thread's action log, for Revert on a card. */
  actions: readonly AgentAction[];
  onRevert?: (action: AgentAction) => Promise<void>;
  onSandboxDownload?: (path: string) => void;
  onCitation?: (token: CitationToken) => void;
  /** The text is still being written: the Markdown reads block by block. */
  streaming: boolean;
};

function useToneColor(): (tone: StepTone) => string {
  const { colors } = useTheme();
  return (tone) => (tone === "success" ? colors.successText : tone === "danger" ? colors.dangerText : tone === "default" ? colors.fg : colors.mutedFg);
}

function StepRow({ activity, running }: { activity: ActivityData; running: boolean }) {
  const st = useStyles();
  const toneColor = useToneColor();
  const { status, title, icon, tone } = stepLook(activity, running);
  const via = integrationWords(activity.integration);
  const color = toneColor(tone);
  const state = status === "running" ? "working" : status === "awaiting_approval" ? "waiting for approval" : status.replace("_", " ");
  return (
    <View style={st.step} accessible accessibilityLabel={`${title}${via ? `, via ${via}` : ""}, ${state}`} testID="chat-step">
      <Icon name={icon} size={14} color={color} />
      <Text variant="small" tone={status === "running" ? "default" : "muted"} numberOfLines={2} style={st.stepTitle}>
        {title}
        {via ? <Text variant="caption" tone="muted">{`  ${via}`}</Text> : null}
      </Text>
    </View>
  );
}

function Reasoning({ text, running }: { text: string; running: boolean }) {
  const st = useStyles();
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <View>
      <Pressable onPress={() => setOpen((v) => !v)} accessibilityRole="button" accessibilityLabel={running ? "Reasoning, being written" : "Reasoning"} aria-expanded={open} style={st.step} testID="chat-thinking">
        <Icon name="memory" size={14} color={colors.mutedFg} />
        <Text variant="small" tone="muted">
          {running ? "Reasoning…" : "Reasoning"}
        </Text>
        <Icon name={open ? "back" : "forward"} size={12} color={colors.mutedFg} />
      </Pressable>
      {open ? (
        <Text variant="small" tone="muted" selectable style={st.reasoningText} testID="chat-thinking-text">
          {text}
        </Text>
      ) : null}
    </View>
  );
}

/** Says `text` once the line has stayed on it a moment ("" says nothing): lib/chat/settledAnnouncer.ts. */
function useStepAnnouncement(text: string) {
  const [announcer] = useState(() => settledAnnouncer((words) => AccessibilityInfo.announceForAccessibility(words)));
  useEffect(() => {
    announcer.update(text);
  }, [announcer, text]);
  useEffect(() => () => announcer.dispose(), [announcer]);
}

function Clock({ startedAt }: { startedAt: number | null }) {
  const now = useSecondClock();
  return <Text variant="caption" tone="muted" testID="chat-steps-clock">{formatElapsed(startedAt ? now - startedAt : 0)}</Text>;
}

function Segment({ item, parts, activities, firstIndices, running, startedAt, timing, children }: { item: Extract<TurnRenderItem, { kind: "segment" }>; parts: readonly ContentPart[]; activities: ReadonlyMap<string, ActivityData>; firstIndices: ReadonlyMap<string, number>; running: boolean; startedAt: number | null; timing: ReturnType<typeof stepsOf>; children?: ReactNode }) {
  const st = useStyles();
  const { colors } = useTheme();
  const toneColor = useToneColor();
  const steps = segmentActivities(parts, item.indices, activities);
  const hasTrace = item.segmentId !== null;
  const expandable = hasExpandableTraceDetails({ parts, indices: item.indices, activities, firstActivityIndices: firstIndices });
  const active = hasTrace ? (running && (item.indices.some((i) => parts[i].type === "reasoning" && (parts[i] as { status?: string }).status === "running") || steps.some((a) => a.status === "running"))) || steps.some((a) => a.status === "awaiting_approval") : item.phase === "spellweaving";
  // One line for the whole segment: the step it is on now, each new step replacing the last (lib/chat/timeline.ts
  // currentTraceStep, the web's rule). The steps are listed only once the line is tapped, live or reloaded.
  const current = hasTrace ? currentTraceStep({ parts, indices: item.indices, activities, firstActivityIndices: firstIndices, threadRunning: running, isPartRunning: (i) => parts[i].type === "reasoning" && (parts[i] as { status?: string }).status === "running" }) : null;
  const look = current?.kind === "activity" ? stepLook(current.activity, running) : null;
  const label = segmentLabel({ hasTrace, active, latestActivityTitle: look?.title, reasoning: current?.kind === "reasoning", phase: item.phase });
  const lineIcon = current?.kind === "reasoning" ? { name: REASONING_ICON, color: colors.mutedFg } : look ? { name: look.icon, color: toneColor(look.tone) } : null;
  useStepAnnouncement(item.live && running ? label : "");
  const [open, setOpen] = useState<boolean | null>(null);
  const shown = open ?? false;
  // Shown only once the turn is over: the recorded active time (the live clock is the Clock while it runs).
  const total = timing?.data.timing && timing.data.timing.status !== "running" ? elapsedMs(timing, 0) : null;
  return (
    <View style={st.segment} testID="chat-steps">
      <Pressable onPress={() => expandable && setOpen(!shown)} disabled={!expandable} accessibilityRole={expandable ? "button" : undefined} aria-expanded={expandable ? shown : undefined} accessibilityLabel={`${label}${item.live && running ? ", working" : ""}`} style={st.segmentHead} testID="chat-steps-head">
        {item.live && (running || active) ? <View style={[st.dot, { backgroundColor: colors.brand }]} /> : null}
        {lineIcon ? (
          <View testID="chat-steps-icon">
            <Icon name={lineIcon.name} size={14} color={lineIcon.color} />
          </View>
        ) : null}
        <Text variant="label" tone={active ? "default" : "muted"} numberOfLines={1} style={st.segmentLabel} testID="chat-steps-label">
          {label}
        </Text>
        {item.live ? (running ? <Clock startedAt={startedAt} /> : total !== null && total > 0 ? <Text variant="caption" tone="muted" testID="chat-steps-time">{`Worked for ${formatElapsed(total)}`}</Text> : null) : null}
        {expandable ? <Icon name={shown ? "back" : "forward"} size={14} color={colors.mutedFg} /> : null}
      </Pressable>
      {shown && expandable ? (
        <View style={st.details}>
          {item.indices.map((index) => {
            const part = parts[index];
            const kind = getTraceLeafKind({ part, index, activities, firstActivityIndices: firstIndices });
            if (kind === "reasoning" && part.type === "reasoning") return <Reasoning key={index} text={part.text} running={part.status === "running" && running} />;
            if (kind === "activity") {
              const id = (part as ToolCallPart).metadata?.activityId as string;
              const activity = activities.get(id);
              return activity ? <StepRow key={index} activity={activity} running={running} /> : null;
            }
            return null;
          })}
        </View>
      ) : null}
      {children}
    </View>
  );
}

/** The approvals whose cards sit at these indices (the web's PendingCards). */
function pendingAt(pending: readonly PendingLike[], parts: readonly ContentPart[], indices: ReadonlySet<number>): PendingLike[] {
  return pending.filter((p) => {
    if (isStructuredQuestion(p)) return false;
    const ids = new Set([p.interruptId, ...p.toolCallIds]);
    for (let i = 0; i < parts.length; i += 1) {
      const part = parts[i];
      if (part.type === "tool-call" && ids.has(part.toolCallId)) return indices.has(i);
    }
    return false;
  });
}

function unmatched(pending: readonly PendingLike[], parts: readonly ContentPart[]): PendingLike[] {
  const ids = new Set(parts.flatMap((p) => (p.type === "tool-call" ? [p.toolCallId] : [])));
  return pending.filter((p) => !isStructuredQuestion(p) && !ids.has(p.interruptId) && !p.toolCallIds.some((id) => ids.has(id)));
}

export const TurnTimeline = memo(function TurnTimeline({ message, running, startedAt, pending, actions, onRevert, onSandboxDownload, onCitation, streaming }: TimelineProps) {
  const st = useStyles();
  const parts = message.parts;
  const journal = useMemo(() => buildActivityLookup(parts), [parts]);
  const firstIndices = useMemo(() => firstToolIndexByActivityId(parts), [parts]);
  const items = useMemo(
    () => buildTurnRenderItems({ parts, threadRunning: running, timingStatus: journal.timing?.status }),
    [parts, running, journal.timing?.status],
  );
  // One numbering for the whole answer, so a chip in its second text goes on from its first (the website's rule),
  // and Copy's [n] and Sources say the same numbers (lib/render/answerPlain.ts).
  const numbers = useMemo(() => answerNumbers(answerTexts(parts)), [parts]);
  const steps = stepsOf(parts);
  const cards = parts.filter((p): p is ToolCallPart => p.type === "tool-call");
  const approvalCards = (list: PendingLike[]) => list.map((p) => <ApprovalCard key={p.interruptId} pending={p} cards={cards} />);
  return (
    <View style={st.root}>
      {items.map((item) => {
        if (item.kind === "segment") {
          const inSegment = pendingAt(pending, parts, new Set(item.indices));
          // Cards inside the trace: an approval still open is the approval chrome (below); a finished tool is its
          // step line, except the few whose card gives more (lib/chat/toolWords.ts showsCardInTrace).
          const traceCards = item.indices.flatMap((i) => {
            const part = parts[i];
            if (part.type !== "tool-call" || isOpenApproval(part) || !showsCardInTrace(part)) return [];
            const action = actionForCard(actions, part, message.turnId, positionInTurn(parts, part.toolCallId, part.toolName));
            const card = <ToolCard key={part.toolCallId} part={part} turnRunning={running} action={action} onRevert={onRevert} onSandboxDownload={onSandboxDownload} />;
            return card ? [card] : [];
          });
          return (
            <Segment key={item.key} item={item} parts={parts} activities={journal.byId} firstIndices={firstIndices} running={running} startedAt={startedAt} timing={steps}>
              {traceCards.length ? <View style={st.cards}>{traceCards}</View> : null}
              {inSegment.length ? <View style={st.cards}>{approvalCards(inSegment)}</View> : null}
            </Segment>
          );
        }
        const part = parts[item.index];
        if (item.kind === "text" && part.type === "text") {
          return part.text ? <Markdown key={`${message.id}-${item.key}`} text={part.text} streaming={streaming} onCitation={onCitation} numbers={numbers} testID="chat-answer-text" /> : null;
        }
        if (item.kind === "body-tool" && part.type === "tool-call") {
          const action = actionForCard(actions, part, message.turnId, positionInTurn(parts, part.toolCallId, part.toolName));
          const here = pendingAt(pending, parts, new Set([item.index]));
          return (
            <View key={item.key} style={st.cards}>
              {isOpenApproval(part) ? null : <ToolCard part={part} turnRunning={running} action={action} onRevert={onRevert} onSandboxDownload={onSandboxDownload} />}
              {approvalCards(here)}
            </View>
          );
        }
        return null;
      })}
      {parts.map((p, i) =>
        p.type === "status" ? (
          <Text key={`status-${i}`} tone={p.code === "error" ? "danger" : "muted"} testID="chat-answer-status">
            {p.text}
          </Text>
        ) : null,
      )}
      {(() => {
        const rest = unmatched(pending, parts);
        return rest.length ? <View style={st.cards}>{approvalCards(rest)}</View> : null;
      })()}
      {running && !answerText(parts) && !cards.length ? <Text tone="muted" testID="chat-answer-waiting">…</Text> : null}
    </View>
  );
});

const useStyles = makeStyles((c) => ({
  root: { gap: space[3] },
  segment: { gap: space[2] },
  segmentHead: { flexDirection: "row", alignItems: "center", gap: space[2], minHeight: 32 },
  segmentLabel: { flexShrink: 1 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  details: { paddingLeft: space[1], gap: space[1], borderLeftWidth: 1, borderLeftColor: c.border, marginLeft: 3 },
  step: { flexDirection: "row", alignItems: "center", gap: space[2], minHeight: 28, paddingLeft: space[2] },
  stepTitle: { flex: 1, minWidth: 0 },
  reasoningText: { paddingLeft: space[6], paddingBottom: space[1], borderRadius: radius.sm },
  cards: { gap: space[2] },
}));
