// The card for a permission_ask whose context says the agent is stuck
// calling the same tool with the same arguments (the web's
// DoomLoopApproval): "I might be stuck", the last arguments, the repeated
// signatures, and Stop and rethink (Reject) or Continue anyway (Approve).
import { useState } from "react";

import type { HitlDecision, InterruptResult } from "../../../lib/chat/hitl";
import type { ToolCallPart } from "../../../lib/chat/parts";
import { Button } from "../../../ui/Button";
import { Text } from "../../../ui/Text";
import { CardButtons, CardCode, CardDivider, CardFrame, CardHead, CardSection } from "../tools/CardFrame";
import { usePhase } from "./usePhase";

export function DoomLoopApproval({ part, result, onDecision, busy }: { part: ToolCallPart; result: InterruptResult; onDecision: (d: HitlDecision) => void; busy?: boolean }) {
  const { phase, setProcessing, setRejected } = usePhase(result);
  const [showSignatures, setShowSignatures] = useState(false);
  const context = (result.context ?? {}) as Record<string, unknown>;
  const threshold = typeof context.threshold === "number" ? context.threshold : 3;
  const stuckTool = (typeof context.tool === "string" && context.tool) || part.toolName;
  const signatures = Array.isArray(context.recent_signatures) ? (context.recent_signatures as string[]) : [];
  const name = stuckTool.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  const args = result.action_requests[0]?.args ?? part.args;
  const preview = Object.keys(args).length ? JSON.stringify(args, null, 2) : null;
  const title = phase === "rejected" ? "Stopped" : phase === "processing" ? "Continuing…" : phase === "complete" ? "Continued" : "I might be stuck";
  const body = phase === "rejected" ? `I stopped retrying ${name} as you asked.` : phase === "complete" || phase === "processing" ? `Continuing to call ${name} as you asked.` : `I called ${name} ${threshold} times in a row with similar arguments. Should I keep going or stop and rethink?`;
  return (
    <CardFrame tone={phase === "rejected" ? "default" : "danger"} testID="hitl-doom-loop">
      <CardHead icon="warning" title={title} subtitle={body} testID="hitl-doom-loop-head" />
      {preview && phase === "pending" ? (
        <>
          <CardDivider />
          <CardSection label="Last arguments">
            <CardCode text={preview} max={600} />
          </CardSection>
        </>
      ) : null}
      {signatures.length && phase === "pending" ? (
        <>
          <CardDivider />
          <CardSection>
            <Button small kind="ghost" label={showSignatures ? "Hide repeated signatures" : `Show repeated signatures (${signatures.length})`} onPress={() => setShowSignatures((v) => !v)} testID="hitl-doom-loop-signatures" />
            {showSignatures ? signatures.map((s) => (
              <Text key={s} variant="caption" tone="muted" selectable>
                {s}
              </Text>
            )) : null}
          </CardSection>
        </>
      ) : null}
      {phase === "pending" ? (
        <>
          <CardDivider />
          <CardButtons>
            <Button small kind="outline" label="Stop and rethink" disabled={busy} onPress={() => { setRejected(); onDecision({ type: "reject", message: "Doom loop: user requested stop." }); }} testID="hitl-doom-loop-stop" />
            <Button small kind="ghost" label="Continue anyway" disabled={busy} onPress={() => { setProcessing(); onDecision({ type: "approve" }); }} testID="hitl-doom-loop-continue" />
          </CardButtons>
        </>
      ) : null}
    </CardFrame>
  );
}
