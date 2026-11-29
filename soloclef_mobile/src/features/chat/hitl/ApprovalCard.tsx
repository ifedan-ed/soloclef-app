// One chrome for every approval (the web's HitlApprovalCard): the tool's own
// card for the action in front (a Drive file, a Nextcloud contact, event or
// note, the doom-loop card, else the generic one; create_automation asks for none: its draft card is its
// approval, automations/chat/AutomationDraftCard). A bundle of several actions takes
// one decision each: a pager (1 / N, "2 of 3 decided", Prev, Next) and
// Submit decisions once every action has one. A single action goes as soon
// as it is decided. Decisions are positional, as the resume protocol wants.
import { useState } from "react";
import { View } from "react-native";

import { isDoomLoopInterrupt, isInterruptResult, type HitlDecision, type InterruptResult, type PendingLike } from "../../../lib/chat/hitl";
import { NEXTCLOUD_CHANGE_TOOLS } from "../../../lib/chat/nextcloudCard";
import type { ToolCallPart } from "../../../lib/chat/parts";
import { Button } from "../../../ui/Button";
import { IconButton } from "../../../ui/IconButton";
import { Text } from "../../../ui/Text";
import { makeStyles } from "../../../ui/theme/ThemeProvider";
import { radius, space } from "../../../ui/theme/tokens";
import { toolWords } from "../chatWords";
import { NextcloudChangeApproval } from "../nextcloud/NextcloudChangeApproval";
import { DriveCreateApproval, DriveTrashApproval } from "../tools/DriveCards";
import { DoomLoopApproval } from "./DoomLoopApproval";
import { GenericApproval } from "./GenericApproval";
import { useHitl } from "./HitlContext";

/** The interrupt narrowed to one action, with any staged decision written on it (the web's sliceForStep). */
export function sliceForStep(data: Record<string, unknown>, index: number, staged: HitlDecision | undefined): InterruptResult {
  const actions = (Array.isArray(data.action_requests) ? data.action_requests : []) as { name: string; args: Record<string, unknown> }[];
  const configs = (Array.isArray(data.review_configs) ? data.review_configs : []) as InterruptResult["review_configs"];
  const action = actions[index];
  const base = staged?.type === "edit" && staged.edited_action ? { ...action, args: staged.edited_action.args } : action;
  const sliced = { ...(data as Partial<InterruptResult>), __interrupt__: true as const, action_requests: base ? [base] : [], review_configs: configs[index] ? [configs[index]] : [] } as InterruptResult;
  if (staged) (sliced as unknown as Record<string, unknown>).__decided__ = staged.type;
  return sliced;
}

/** The card for one action: the tool's own, the doom-loop one, or the generic one. */
function Body({ part, result, onDecision, busy }: { part: ToolCallPart; result: InterruptResult; onDecision: (d: HitlDecision) => void; busy: boolean }) {
  if (isDoomLoopInterrupt(result)) return <DoomLoopApproval part={part} result={result} onDecision={onDecision} busy={busy} />;
  switch (part.toolName) {
    case "create_google_drive_file":
      return <DriveCreateApproval part={part} result={result} onDecision={onDecision} busy={busy} />;
    case "delete_google_drive_file":
      return <DriveTrashApproval part={part} result={result} onDecision={onDecision} busy={busy} />;
    default:
      if (NEXTCLOUD_CHANGE_TOOLS.has(part.toolName)) return <NextcloudChangeApproval part={part} result={result} onDecision={onDecision} busy={busy} />;
      return <GenericApproval part={part} result={result} onDecision={onDecision} busy={busy} />;
  }
}

/**
 * An approval the turn waits on, with the tool cards it belongs to
 * (`cards[i]` answers `action_requests[i]`). A card drawn from the saved
 * chat already carries the interrupt on its result; the pending list says
 * which cards are still open.
 */
export function ApprovalCard({ pending, cards }: { pending: PendingLike; cards: readonly ToolCallPart[] }) {
  const st = useStyles();
  const hitl = useHitl();
  const total = pending.toolCallIds.length;
  const [step, setStep] = useState(0);
  const [local, setLocal] = useState<Map<string, HitlDecision>>(new Map());
  if (!total || !hitl) return null;
  const multi = total >= 2;
  const index = Math.min(step, total - 1);
  const id = pending.toolCallIds[index];
  const card = cards.find((c) => c.toolCallId === id) ?? cards[index];
  if (!card) return null;
  const staged = local.get(id) ?? hitl.staged(id);
  const result = sliceForStep(pending.data, index, staged);
  const decide = (d: HitlDecision) => {
    const next = new Map(local);
    next.set(id, d);
    setLocal(next);
    if (!multi) {
      hitl.decide(id, d);
      return;
    }
    // On to the next undecided action; a decided one revisited with Prev stays where it was.
    for (let i = index + 1; i < total; i += 1) {
      if (!next.has(pending.toolCallIds[i])) {
        setStep(i);
        break;
      }
    }
  };
  const decided = pending.toolCallIds.filter((t) => local.has(t)).length;
  const canSubmit = decided === total;
  const submit = () => {
    if (!canSubmit) return;
    pending.toolCallIds.forEach((t) => {
      const d = local.get(t);
      if (d) hitl.decide(t, d);
    });
  };
  return (
    <View style={st.wrap} testID="chat-approval">
      <Body key={`${pending.interruptId}-${index}`} part={{ ...card, args: result.action_requests[0]?.args ?? card.args, result }} result={result} onDecision={decide} busy={hitl.submitting} />
      {multi ? (
        <View style={st.pager} testID="chat-approval-pager">
          <IconButton icon="back" label="Previous approval" disabled={index === 0} onPress={() => setStep(index - 1)} testID="chat-approval-prev" />
          <Text variant="label">{`${index + 1} / ${total}`}</Text>
          <Text variant="small" tone="muted">{` · ${decided} of ${total} decided`}</Text>
          <IconButton icon="forward" label="Next approval" disabled={!local.has(id) || index >= total - 1} onPress={() => setStep(index + 1)} testID="chat-approval-next" />
          <Text variant="caption" tone="muted" numberOfLines={1} style={st.grow}>
            {toolWords(result.action_requests[0]?.name ?? card.toolName)}
          </Text>
          <Button small label="Submit decisions" disabled={!canSubmit || hitl.submitting} onPress={submit} testID="chat-approval-submit" />
        </View>
      ) : null}
    </View>
  );
}

/** Whether a tool card's result is an open approval (drawn as an ApprovalCard, not a tool card). */
export function isOpenApproval(part: ToolCallPart): boolean {
  return isInterruptResult(part.result) && !part.result.__decided__;
}

const useStyles = makeStyles((c) => ({
  wrap: { gap: space[2] },
  pager: { flexDirection: "row", alignItems: "center", gap: space[1], flexWrap: "wrap", borderWidth: 1, borderColor: c.border, borderRadius: radius.md, paddingHorizontal: space[2], paddingVertical: space[1], backgroundColor: c.muted },
  grow: { flex: 1, minWidth: 60 },
}));
