// An answer's parts in order (plan §2.3 "Steps timeline with a running
// clock"): the web's InterleavedMessageParts, drawn natively. While the
// answer works, a trace segment is one line (the step it is on, replacing
// the step before it; the turn's clock on the live one); tapping it opens
// the Summary sheet of the steps (SummarySheet.tsx). Once the answer is done
// the line goes and the answer stands alone: its workings are in Summary,
// under the answer (the owner, 2026-12-02: "no need for all those workings and
// tools calls to show in chat area… just showing progress is enough"; the
// same as Hearth Copilot). A failed step is never named. A body tool is its
// card (what the answer made); text is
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
import { answerText, answerTexts, type ChatMessage, type ContentPart, type ToolCallPart } from "../../../lib/chat/parts";
import { settledAnnouncer } from "../../../lib/chat/settledAnnouncer";
import { answerNumbers } from "../../../lib/render/answerPlain";
import type { CitationToken } from "../../../lib/render/citations";
import { buildActivityLookup, buildTurnRenderItems, currentTraceStep, firstToolIndexByActivityId, segmentActivities, segmentLabel, type TurnRenderItem } from "../../../lib/chat/timeline";
import { showsCardInTrace } from "../../../lib/chat/toolWords";
import { formatElapsed, useSecondClock } from "../../../lib/clock/secondClock";
import { Icon } from "../../../ui/Icon";
import { Markdown } from "../../../ui/markdown/Markdown";
import { Text } from "../../../ui/Text";
import { makeStyles, useTheme } from "../../../ui/theme/ThemeProvider";
import { space } from "../../../ui/theme/tokens";
import { ApprovalCard, isOpenApproval } from "../hitl/ApprovalCard";
import { ToolCard } from "../tools/ToolCard";
import { openSheet } from "../../sheets/catalog";
import type { LiveMessage } from "./SummarySheet";
import { stepLook } from "./stepLook";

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
  /** The answer as it is now, for the Summary sheet a tap on the working line opens. */
  live: LiveMessage;
};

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

function Segment({ item, parts, activities, firstIndices, running, startedAt, live, children }: { item: Extract<TurnRenderItem, { kind: "segment" }>; parts: readonly ContentPart[]; activities: ReadonlyMap<string, ActivityData>; firstIndices: ReadonlyMap<string, number>; running: boolean; startedAt: number | null; live: LiveMessage; children?: ReactNode }) {
  const st = useStyles();
  const { colors } = useTheme();
  const steps = segmentActivities(parts, item.indices, activities);
  const hasTrace = item.segmentId !== null;
  const active = hasTrace ? (running && (item.indices.some((i) => parts[i].type === "reasoning" && (parts[i] as { status?: string }).status === "running") || steps.some((a) => a.status === "running"))) || steps.some((a) => a.status === "awaiting_approval") : item.phase === "spellweaving";
  // One line for the whole segment: the step it is on now, each new step replacing the last (lib/chat/timeline.ts
  // currentTraceStep, the web's rule). The steps are listed in the Summary sheet the line opens.
  const current = hasTrace ? currentTraceStep({ parts, indices: item.indices, activities, firstActivityIndices: firstIndices, threadRunning: running, isPartRunning: (i) => parts[i].type === "reasoning" && (parts[i] as { status?: string }).status === "running" }) : null;
  // A failed step is never named on the line (the model tries another way): the line says the phase instead.
  const look = current?.kind === "activity" && current.activity.status !== "error" ? stepLook(current.activity, running) : null;
  const label = segmentLabel({ hasTrace, active, latestActivityTitle: look?.title, reasoning: current?.kind === "reasoning", phase: item.phase });
  useStepAnnouncement(item.live && running ? label : "");
  // Only the live segment of the running answer is drawn; a finished answer has no step line (its steps are in
  // Summary under it). What a segment still holds for the person, an approval waiting, stays.
  const working = item.live && running;
  if (!working) return children ? <View style={st.segment}>{children}</View> : null;
  return (
    <View style={st.segment} testID="chat-steps">
      <Pressable onPress={() => openSheet("turn-summary", { source: live })} accessibilityRole="button" accessibilityLabel={`${label}, working. Show the steps`} style={st.segmentHead} testID="chat-steps-head">
        <WorkingDots color={colors.brand} muted={colors.mutedFg} />
        <Text variant="label" tone="default" numberOfLines={1} style={st.segmentLabel} testID="chat-steps-label">
          {label}
        </Text>
        <Clock startedAt={startedAt} />
        <Icon name="forward" size={14} color={colors.mutedFg} />
      </Pressable>
      {children}
    </View>
  );
}

/** Three small dots, the moving one in the accent colour (still when the phone asks for less motion). */
function WorkingDots({ color, muted }: { color: string; muted: string }) {
  const st = useStyles();
  const [step, setStep] = useState(0);
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduce, () => {});
  }, []);
  useEffect(() => {
    if (reduce) return;
    const t = setInterval(() => setStep((s) => (s + 1) % 3), 400);
    return () => clearInterval(t);
  }, [reduce]);
  return (
    <View style={st.dots} testID="chat-steps-dots">
      {[0, 1, 2].map((i) => (
        <View key={i} style={[st.dot, { backgroundColor: !reduce && i === step ? color : muted }]} />
      ))}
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

export const TurnTimeline = memo(function TurnTimeline({ message, running, startedAt, pending, actions, onRevert, onSandboxDownload, onCitation, streaming, live }: TimelineProps) {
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
            <Segment key={item.key} item={item} parts={parts} activities={journal.byId} firstIndices={firstIndices} running={running} startedAt={startedAt} live={live}>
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

const useStyles = makeStyles(() => ({
  root: { gap: space[3] },
  segment: { gap: space[2] },
  segmentHead: { flexDirection: "row", alignItems: "center", gap: space[2], minHeight: 36 },
  segmentLabel: { flex: 1, minWidth: 0 },
  dots: { flexDirection: "row", gap: 3, alignItems: "center" },
  dot: { width: 5, height: 5, borderRadius: 3 },
  cards: { gap: space[2] },
}));
