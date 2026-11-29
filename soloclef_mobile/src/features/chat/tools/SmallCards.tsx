// The small tool cards (plan §2.3 "Tool cards"): memory updated (the web's
// user-memory.tsx), a sandbox command with its output and exit code
// (sandbox-execute.tsx), a document verified (verify-artifact.tsx), an old
// podcast or report that can't be opened here (legacy-deliverable.tsx), and
// the generic card for any other tool: its name, Running / Done / Failed /
// Cancelled, and its inputs and result folded under it, with Revert when
// the action log says it can be undone (default-fallback-card.tsx).
import { useState } from "react";
import { Pressable, View } from "react-native";

import { isRevertible, type AgentAction } from "../../../lib/chat/actions";
import type { ToolCallPart } from "../../../lib/chat/parts";
import { Button } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { Text } from "../../../ui/Text";
import { makeStyles, useTheme } from "../../../ui/theme/ThemeProvider";
import { space } from "../../../ui/theme/tokens";
import { useToast } from "../../../ui/Toast";
import { decidedAs, toolWords } from "../chatWords";
import { CardButtons, CardCode, CardDivider, CardFrame, CardHead, CardSection } from "./CardFrame";

export type CardStatus = "running" | "completed" | "error" | "cancelled";

/** What a tool card is up to: running until it has a result; aborted when the turn stopped before it; failed when it says so. */
export function cardStatus(part: ToolCallPart, turnRunning: boolean): CardStatus {
  if (part.state === "aborted") return "cancelled";
  if (part.result === undefined) return turnRunning ? "running" : "cancelled";
  const r = part.result as Record<string, unknown> | string | null;
  if (typeof r === "object" && r !== null && (r.status === "error" || r.status === "failed" || (typeof r.error === "string" && r.error))) return "error";
  return "completed";
}

/** The reason in a failed result, if any (the web's deriveResultMessage). */
export function resultMessage(result: unknown): string | null {
  if (result == null) return null;
  if (typeof result === "string") return result;
  if (typeof result !== "object") return null;
  const r = result as { error?: unknown; message?: unknown };
  if (typeof r.error === "string") return r.error;
  if (typeof r.message === "string") return r.message;
  try {
    return JSON.stringify(result);
  } catch {
    return null;
  }
}

export function MemoryCard({ part, status }: { part: ToolCallPart; status: CardStatus }) {
  const r = (part.result ?? {}) as { status?: string; message?: string; warning?: string };
  if (status === "running") return <CardFrame testID="tool-memory"><CardHead icon="memory" title="Updating memory…" /></CardFrame>;
  if (r.status === "error") return <CardFrame testID="tool-memory"><CardHead icon="memory" tone="danger" title="Failed to update memory" subtitle={r.message} /></CardFrame>;
  if (r.status === "saved") return <CardFrame testID="tool-memory"><CardHead icon="memory" title="Memory updated" subtitle={r.warning} /></CardFrame>;
  return null;
}

const EXIT_RE = /\n?\[Command exited with code (-?\d+)\]/;
const FULL_OUTPUT_RE = /\n?\[Full output: (.+)\]\s*$/m;

/** A sandbox result's parts (the web's parseResult). */
export function parseSandboxResult(result: unknown): { exitCode: number | null; output: string; fullOutputPath: string | null; truncated: boolean } {
  const r = result as { result?: unknown; output?: unknown; error?: unknown } | string | null | undefined;
  const raw = typeof r === "string" ? r : typeof r === "object" && r !== null ? String(r.error || r.result || r.output || "") : "";
  const exit = raw.match(EXIT_RE);
  const full = raw.match(FULL_OUTPUT_RE);
  return { exitCode: exit ? Number(exit[1]) : null, output: raw.replace(EXIT_RE, "").replace(FULL_OUTPUT_RE, "").trim(), fullOutputPath: full?.[1]?.trim() || null, truncated: raw.includes("… [output truncated]") };
}

const shorten = (value: string, max = 80) => (value.length <= max ? value : `${value.slice(0, max)}…`);

export function SandboxCard({ part, status, onDownload }: { part: ToolCallPart; status: CardStatus; onDownload?: (path: string) => void }) {
  const [open, setOpen] = useState(false);
  const command = typeof part.args.code_or_command === "string" ? part.args.code_or_command : "…";
  const language = typeof part.args.language === "string" ? part.args.language : undefined;
  if (status === "running") return <CardFrame testID="tool-sandbox"><CardHead icon="code" title={shorten(command)} subtitle="Running…" /></CardFrame>;
  if (status === "cancelled") return <CardFrame testID="tool-sandbox"><CardHead icon="code" tone="muted" title={shorten(command)} subtitle="Not run" /></CardFrame>;
  const parsed = parseSandboxResult(part.result);
  const failed = status === "error" || (parsed.exitCode !== null && parsed.exitCode !== 0);
  const details = command.length > 80 || command.includes("\n") || parsed.output.length > 0 || parsed.fullOutputPath !== null;
  return (
    <CardFrame tone={failed ? "danger" : "default"} testID="tool-sandbox">
      <Pressable onPress={() => details && setOpen((v) => !v)} accessibilityRole={details ? "button" : undefined} aria-expanded={details ? open : undefined} accessibilityLabel={`${language ? `${language}: ` : ""}${shorten(command)}${parsed.exitCode !== null ? `, exit code ${parsed.exitCode}` : ""}`} testID="tool-sandbox-toggle">
        <CardHead icon="code" title={shorten(command)} subtitle={[language, parsed.exitCode !== null ? `exit ${parsed.exitCode}` : null, failed ? "failed" : null].filter(Boolean).join(" · ") || undefined} tone={failed ? "danger" : "default"} right={details ? <Icon name={open ? "back" : "forward"} size={16} /> : undefined} />
      </Pressable>
      {open ? (
        <>
          <CardDivider />
          <CardSection>
            {command.length > 80 || command.includes("\n") ? <CardCode text={command} testID="tool-sandbox-command" /> : null}
            {parsed.output ? <CardCode text={parsed.output} max={4000} testID="tool-sandbox-output" /> : null}
            {parsed.fullOutputPath ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: space[2], flexWrap: "wrap" }}>
                <Text variant="caption" tone="muted" style={{ flex: 1 }}>{`Full output: ${parsed.fullOutputPath}`}</Text>
                {onDownload ? <Button small kind="outline" icon="download" label="Download" onPress={() => onDownload(parsed.fullOutputPath!)} testID="tool-sandbox-download" /> : null}
              </View>
            ) : null}
            {parsed.truncated ? (
              <Text variant="caption" tone="muted">
                Output was truncated in this view.
              </Text>
            ) : null}
          </CardSection>
        </>
      ) : null}
    </CardFrame>
  );
}

export function VerifyCard({ part, status }: { part: ToolCallPart; status: CardStatus }) {
  const [open, setOpen] = useState(false);
  if (status === "running") return <CardFrame testID="tool-verify"><CardHead icon="checked" title="Verifying document…" /></CardFrame>;
  const raw = part.result as { status?: string; findings?: string[]; notes?: string[]; page_count?: number | null; verification_unavailable?: string | null; result?: unknown } | undefined;
  const parsed = raw && typeof raw === "object" && "status" in raw ? raw : ((raw as { result?: typeof raw })?.result ?? null);
  const verified = parsed?.status === "verified";
  const unavailable = verified && !!parsed?.verification_unavailable;
  const label = verified && !unavailable ? "Document verified" : unavailable ? "Visual review unavailable" : "Document needs changes";
  const details = [...(parsed?.findings ?? []), ...(parsed?.notes ?? []), ...(parsed?.verification_unavailable ? [parsed.verification_unavailable] : [])];
  return (
    <CardFrame tone={verified ? (unavailable ? "warning" : "default") : "danger"} testID="tool-verify">
      <Pressable onPress={() => details.length && setOpen((v) => !v)} accessibilityRole="button" aria-expanded={open} accessibilityLabel={label}>
        <CardHead icon="checked" title={label} subtitle={parsed?.page_count ? `${parsed.page_count} pages` : undefined} right={details.length ? <Icon name={open ? "back" : "forward"} size={16} /> : undefined} />
      </Pressable>
      {open ? (
        <>
          <CardDivider />
          <CardSection>
            {details.map((d) => (
              <Text key={d} variant="small">{`• ${d}`}</Text>
            ))}
          </CardSection>
        </>
      ) : null}
    </CardFrame>
  );
}

/** An old report or résumé (the web's LegacyDeliverableToolUI): it can't be opened any more. */
export function LegacyCard() {
  return <CardFrame tone="danger" testID="tool-legacy"><CardHead icon="warning" tone="danger" title="Content unavailable" subtitle="This content can't be opened. Ask me to regenerate it." /></CardFrame>;
}

/** Any other tool: its name and state, the inputs and result under it, and Revert where the action log allows. */
export function GenericToolCard({ part, status, action, onRevert }: { part: ToolCallPart; status: CardStatus; action: AgentAction | null; onRevert?: (action: AgentAction) => Promise<void>; }) {
  const st = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const [open, setOpen] = useState(status === "running");
  const [reverting, setReverting] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const decided = decidedAs(part);
  const name = toolWords(part.toolName);
  const subtitle = status === "error" || status === "cancelled" ? resultMessage(part.result) : decided ? (decided === "reject" ? "Rejected" : decided === "edit" ? "Edited and approved" : "Approved") : null;
  const icon = status === "error" ? "warning" : status === "cancelled" ? "close" : status === "running" ? "clock" : "check";
  const color = status === "error" ? colors.dangerText : status === "completed" ? colors.successText : colors.mutedFg;
  const argsText = part.argsText ?? (Object.keys(part.args).length ? JSON.stringify(part.args, null, 2) : "");
  const resultText = part.result === undefined ? null : typeof part.result === "string" ? part.result : JSON.stringify(part.result, null, 2);
  const canRevert = !!action && !!onRevert && isRevertible(action);
  const revert = async () => {
    if (!action || !onRevert) return;
    setReverting(true);
    try {
      await onRevert(action);
    } catch (e) {
      toast(e instanceof Error && e.message ? e.message : "Failed to revert the action.", { error: true });
    } finally {
      setReverting(false);
      setConfirm(false);
    }
  };
  return (
    <CardFrame tone={status === "error" ? "danger" : "default"} style={status === "cancelled" ? { opacity: 0.6 } : undefined} testID="chat-tool">
      <Pressable onPress={() => setOpen((v) => !v)} accessibilityRole="button" aria-expanded={open} accessibilityLabel={`${name}: ${status === "running" ? "running" : status === "error" ? "failed" : status === "cancelled" ? "cancelled" : "done"}`} testID="chat-tool-toggle">
        <CardHead icon={icon} iconColor={color} title={name} subtitle={[status === "running" ? "Running" : status === "error" ? "Failed" : status === "cancelled" ? "Cancelled" : null, subtitle].filter(Boolean).join(" · ") || undefined} tone={status === "error" ? "danger" : status === "cancelled" ? "muted" : "default"} right={<Icon name={open ? "back" : "forward"} size={16} color={colors.mutedFg} />} />
      </Pressable>
      {open ? (
        <>
          <CardDivider />
          <CardSection label="Inputs">
            {argsText ? <CardCode text={argsText} testID="chat-tool-args" /> : (
              <Text variant="caption" tone="muted">
                Waiting for input…
              </Text>
            )}
          </CardSection>
          {status !== "cancelled" && resultText !== null ? (
            <>
              <CardDivider />
              <CardSection label="Result">
                <CardCode text={resultText} max={4000} testID="chat-tool-result" />
              </CardSection>
            </>
          ) : null}
        </>
      ) : null}
      {canRevert ? (
        <>
          <CardDivider />
          <CardButtons>
            {confirm ? (
              <View style={st.confirm}>
                <Text variant="small">{`Revert ${toolWords(action!.tool_name)}? Your chat is kept; only what the agent changed is rolled back where possible.`}</Text>
                <View style={{ flexDirection: "row", gap: space[2] }}>
                  <Button small kind="ghost" label="Cancel" disabled={reverting} onPress={() => setConfirm(false)} testID="chat-tool-revert-cancel" />
                  <Button small kind="destructive" label="Revert" busy={reverting} feelAs="delete" onPress={() => void revert()} testID="chat-tool-revert-confirm" />
                </View>
              </View>
            ) : (
              <Button small kind="outline" icon="refresh" label="Revert" onPress={() => setConfirm(true)} testID="chat-tool-revert" />
            )}
          </CardButtons>
        </>
      ) : null}
    </CardFrame>
  );
}

const useStyles = makeStyles(() => ({
  confirm: { flex: 1, gap: space[2] },
}));
