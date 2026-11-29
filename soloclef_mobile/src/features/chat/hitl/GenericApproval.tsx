// The approval card for any tool the chat has no card of its own for (the
// web's GenericHitlApproval): what the tool wants to do, its inputs (editable
// when the server allows Edit), Approve, Always allow (an MCP tool), Reject.
// An MCP tool says which server it comes from and what it is for.
import { useMemo, useState } from "react";
import { TextInput, View } from "react-native";

import { hasEditableInput, isEditableInput } from "../../../lib/chat/editableInputs";
import { allowedDecisions, interruptWords, type HitlDecision, type InterruptResult } from "../../../lib/chat/hitl";
import type { ToolCallPart } from "../../../lib/chat/parts";
import { Button } from "../../../ui/Button";
import { IconButton } from "../../../ui/IconButton";
import { Text } from "../../../ui/Text";
import { makeStyles, useTheme } from "../../../ui/theme/ThemeProvider";
import { radius, space, type } from "../../../ui/theme/tokens";
import { toolWords } from "../chatWords";
import { CardButtons, CardCode, CardDivider, CardFrame, CardHead, CardSection } from "../tools/CardFrame";
import { usePhase } from "./usePhase";

export function GenericApproval({ part, result, onDecision, busy }: { part: ToolCallPart; result: InterruptResult; onDecision: (d: HitlDecision) => void; busy?: boolean }) {
  const st = useStyles();
  const { colors } = useTheme();
  const { phase, setProcessing, setRejected } = usePhase(result);
  const args = result.action_requests[0]?.args ?? part.args;
  const [edited, setEdited] = useState<Record<string, unknown>>(args);
  const [editing, setEditing] = useState(false);
  const name = toolWords(result.action_requests[0]?.name ?? part.toolName);
  const allowed = allowedDecisions(result);
  // Edit only when some input is one a line of text can change.
  const canEdit = allowed.includes("edit") && hasEditableInput(args);
  const { mcpServer, description } = interruptWords(part);
  const changed = useMemo(() => JSON.stringify(edited) !== JSON.stringify(args), [edited, args]);
  const approve = () => {
    if (phase !== "pending") return;
    const isEdited = editing && changed;
    setProcessing();
    onDecision({ type: isEdited ? "edit" : "approve", ...(isEdited ? { edited_action: { name: result.action_requests[0]?.name ?? part.toolName, args: edited } } : {}) });
  };
  const title = phase === "rejected" ? `${name}: rejected` : phase === "processing" || phase === "complete" ? `${name}: approved` : name;
  const subtitle = phase === "processing" ? "Running…" : phase === "complete" ? "Done" : phase === "rejected" ? "Not done" : "Needs your approval to go ahead";
  const entries = Object.entries(args);
  return (
    <CardFrame testID="hitl-generic">
      <CardHead
        icon="tools"
        title={title}
        subtitle={[subtitle, mcpServer ? `via ${mcpServer}` : null].filter(Boolean).join(" · ")}
        testID="hitl-generic-head"
        right={phase === "pending" && canEdit && !editing ? <IconButton icon="edit" label="Edit the inputs" onPress={() => setEditing(true)} testID="hitl-generic-edit" /> : undefined}
      />
      {description && phase === "pending" ? (
        <>
          <CardDivider />
          <CardSection>
            <Text variant="small" tone="muted">
              {description}
            </Text>
          </CardSection>
        </>
      ) : null}
      {entries.length ? (
        <>
          <CardDivider />
          <CardSection label="Inputs">
            {phase === "pending" && editing ? (
              <View style={{ gap: space[2] }}>
                {entries.map(([key, value]) => {
                  if (!isEditableInput(value)) {
                    return (
                      <View key={key} style={{ gap: 4 }}>
                        <Text variant="caption" tone="muted">
                          {key}
                        </Text>
                        <CardCode text={JSON.stringify(value, null, 2)} testID={`hitl-generic-fixed-${key}`} />
                      </View>
                    );
                  }
                  const text = edited[key] == null ? "" : String(edited[key]);
                  const long = String(value ?? "").length > 120;
                  return (
                    <View key={key} style={{ gap: 4 }}>
                      <Text variant="caption" tone="muted">
                        {key}
                      </Text>
                      <TextInput value={text} onChangeText={(v) => setEdited((e) => ({ ...e, [key]: v }))} multiline={long} style={[st.input, { color: colors.fg, borderColor: colors.border }]} accessibilityLabel={key} testID={`hitl-generic-field-${key}`} />
                    </View>
                  );
                })}
              </View>
            ) : (
              <CardCode text={JSON.stringify(args, null, 2)} testID="hitl-generic-args" />
            )}
          </CardSection>
        </>
      ) : null}
      {phase === "pending" ? (
        <>
          <CardDivider />
          <CardButtons>
            {allowed.includes("approve") ? <Button small label={editing && changed ? "Approve with edits" : "Approve"} feelAs="approve" busy={busy} onPress={approve} testID="hitl-approve" /> : null}
            {allowed.includes("approve_always") ? <Button small kind="outline" label="Always allow" disabled={busy} onPress={() => { setProcessing(); onDecision({ type: "approve_always" }); }} testID="hitl-always" /> : null}
            {allowed.includes("reject") ? <Button small kind="ghost" label="Reject" disabled={busy} onPress={() => { setRejected(); onDecision({ type: "reject", message: "User rejected the action." }); }} testID="hitl-reject" /> : null}
          </CardButtons>
        </>
      ) : null}
    </CardFrame>
  );
}

const useStyles = makeStyles((c) => ({
  input: { ...type.small, borderWidth: 1, borderRadius: radius.sm, paddingHorizontal: space[3], paddingVertical: space[2], minHeight: 40, backgroundColor: c.card },
}));
