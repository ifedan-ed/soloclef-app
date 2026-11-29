// The approval card of a Nextcloud change (a contact, an event or a note):
// the web's nextcloud-change-approval.tsx. Each field as it is now, struck
// through, and as it will be; a note's text as a line diff; for a repeating
// event, whether the change is for this occurrence only or every occurrence,
// and how the series repeats. Approve or Reject only: no "Always allow" (each
// such change asks every time, nextcloudtools.AlwaysAskNames) and no editing
// here (a different change is asked for again in the chat).
//
// Approve stays off until the change is shown: approving what cannot be
// shown would be approving blind. When the server says the change cannot be
// made (the event was deleted meanwhile, the calendar is read-only), the card
// says why and only Reject is left to do.
import { useQuery } from "@tanstack/react-query";
import { View } from "react-native";

import { accountKey } from "../../../lib/api/queryKeys";
import type { HitlDecision, InterruptResult } from "../../../lib/chat/hitl";
import type { ToolCallPart } from "../../../lib/chat/parts";
import { Button } from "../../../ui/Button";
import { Text } from "../../../ui/Text";
import { makeStyles, useTheme } from "../../../ui/theme/ThemeProvider";
import { radius, space } from "../../../ui/theme/tokens";
import { useAccountScope } from "../../settings/account";
import { toolWords } from "../chatWords";
import { useHitl } from "../hitl/HitlContext";
import { usePhase } from "../hitl/usePhase";
import { CardButtons, CardDivider, CardFrame, CardHead, CardSection } from "../tools/CardFrame";
import { changeIcon, fetchChangePreview, fieldLook, refusalSentence, scopeText, type ChangePreview, type FieldChange } from "./changePreview";

/** The message a rejection sends back to the model: the web's words. */
const REJECTED = "User rejected the change.";

/** One field: what it is now, struck through, and what it will be; a note's text as its lines. */
function Field({ change, action, testID }: { change: FieldChange; action: string; testID: string }) {
  const st = useStyles();
  const { colors } = useTheme();
  const look = fieldLook(change, action);
  return (
    <View style={st.field} testID={testID}>
      <Text variant="caption" tone="muted">
        {change.field}
      </Text>
      {change.lines ? (
        <View style={[st.diff, { backgroundColor: colors.muted }]} testID={`${testID}-lines`}>
          {change.lines.map((line, index) => {
            const added = line.op === "+";
            const removed = line.op === "-";
            const gap = line.op === "…";
            return (
              <Text
                // The lines are fixed for the card's life.
                key={index}
                variant="small"
                selectable
                style={[st.line, gap && st.gap, { color: added ? colors.successText : removed ? colors.dangerText : gap ? colors.mutedFg : colors.fg }]}
              >
                {gap ? line.text : `${line.op} ${line.text}`}
              </Text>
            );
          })}
        </View>
      ) : (
        <View style={st.values}>
          {change.before ? (
            <Text variant="small" tone="muted" style={look.strike ? st.strike : undefined} testID={`${testID}-before`}>
              {change.before}
            </Text>
          ) : null}
          {change.after ? (
            <Text variant="small" testID={`${testID}-after`}>
              {change.after}
            </Text>
          ) : null}
          {look.removed ? (
            <Text variant="caption" tone="muted">
              Removed
            </Text>
          ) : null}
        </View>
      )}
    </View>
  );
}

/** What the change will do, as the server worked it out. */
function PreviewBody({ preview }: { preview: ChangePreview }) {
  const st = useStyles();
  const { colors } = useTheme();
  const scope = scopeText(preview);
  return (
    <CardSection testID="nextcloud-change-preview">
      <View>
        <Text variant="label" numberOfLines={2} testID="nextcloud-change-title">
          {preview.title || "Untitled"}
        </Text>
        {preview.where ? (
          <Text variant="caption" tone="muted" numberOfLines={1} testID="nextcloud-change-where">
            {preview.where}
          </Text>
        ) : null}
      </View>
      {scope ? (
        // Amber, as on the website: which events change is the one thing on a series' card that must not be missed.
        <View style={[st.scope, { borderColor: colors.warningText }]}>
          <Text variant="caption" style={{ color: colors.warningText }} testID="nextcloud-change-scope">
            {scope}
          </Text>
        </View>
      ) : null}
      {preview.repeats ? (
        <Text variant="caption" tone="muted" testID="nextcloud-change-repeats">
          {preview.repeats}
        </Text>
      ) : null}
      {(preview.fields ?? []).map((change, index) => (
        <Field key={change.field} change={change} action={preview.action} testID={`nextcloud-change-field-${index}`} />
      ))}
      {preview.note ? (
        <Text variant="caption" tone="muted" testID="nextcloud-change-note">
          {preview.note}
        </Text>
      ) : null}
    </CardSection>
  );
}

export function NextcloudChangeApproval({ part, result, onDecision, busy }: { part: ToolCallPart; result: InterruptResult; onDecision: (d: HitlDecision) => void; busy?: boolean }) {
  const hitl = useHitl();
  const { accountId } = useAccountScope();
  const { phase, setProcessing, setRejected } = usePhase(result);
  const threadId = hitl?.threadId ?? null;
  const callId = part.toolCallId;
  const preview = useQuery({
    queryKey: accountKey(accountId ?? "-", "nextcloud-change-preview", threadId ?? 0, callId),
    queryFn: () => fetchChangePreview(threadId as number, callId),
    // Only while the person decides: afterwards the change is made, or not,
    // and what Nextcloud holds then is no longer "before".
    enabled: phase === "pending" && !!accountId && typeof threadId === "number" && callId !== "",
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
    // What a contact or an event holds is the person's own: never saved on the phone.
    meta: { noPersist: true },
  });
  const shown = preview.data?.preview;
  // Without the chat's id there is nothing to ask (never in a chat on screen); the card says so rather than wait for ever.
  const loading = preview.isPending && typeof threadId === "number";
  const canApprove = phase === "pending" && !!shown;
  const name = toolWords(result.action_requests[0]?.name ?? part.toolName);
  const subtitle = phase === "processing" ? "Working…" : phase === "complete" ? "Approved" : phase === "rejected" ? "Rejected" : "Needs your approval";
  const approve = () => {
    if (!canApprove) return;
    setProcessing();
    onDecision({ type: "approve" });
  };
  const reject = () => {
    setRejected();
    onDecision({ type: "reject", message: REJECTED });
  };
  return (
    <CardFrame testID="nextcloud-change">
      <CardHead icon={changeIcon(part.toolName)} title={name} subtitle={subtitle} testID="nextcloud-change-head" />
      {phase === "pending" ? (
        <>
          <CardDivider />
          {loading ? (
            <CardSection testID="nextcloud-change-loading">
              <Text variant="small" tone="muted" accessibilityRole="progressbar" accessibilityLabel="Loading the change">
                Loading the change…
              </Text>
            </CardSection>
          ) : shown ? (
            <PreviewBody preview={shown} />
          ) : (
            <CardSection testID="nextcloud-change-refusal">
              <Text variant="small" tone="danger" accessibilityRole="alert">
                {refusalSentence(preview.data?.refusal) ?? "The change could not be shown."}
              </Text>
              {/* A failed request (offline, a timeout) may work again; a refusal is the server's answer and would not. */}
              {preview.isError ? <Button small kind="secondary" icon="refresh" label="Try again" onPress={() => void preview.refetch()} testID="nextcloud-change-retry" /> : null}
            </CardSection>
          )}
          <CardDivider />
          <CardButtons>
            <Button small label="Approve" feelAs="approve" disabled={!canApprove} busy={busy} onPress={approve} testID="hitl-approve" />
            <Button small kind="ghost" label="Reject" disabled={busy} onPress={reject} testID="hitl-reject" />
          </CardButtons>
        </>
      ) : null}
    </CardFrame>
  );
}

const useStyles = makeStyles(() => ({
  field: { gap: 2, minWidth: 0 },
  values: { gap: 2 },
  strike: { textDecorationLine: "line-through" },
  diff: { borderRadius: radius.sm, padding: space[2], gap: 1 },
  line: { fontFamily: "monospace" },
  gap: { fontStyle: "italic" },
  scope: { borderWidth: 1, borderRadius: radius.sm, paddingHorizontal: space[2], paddingVertical: space[1], alignSelf: "flex-start" },
}));
