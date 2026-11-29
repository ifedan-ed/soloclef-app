// The chat's sheets (plan §2.3), one at a time through the queue
// (ui/sheets): + (upload a source, MCP connectors), Tools (which tools the
// assistant may use, kept for every message),
// Model (the account's chat model), a citation (the passage with its
// neighbours, the source's Summary, Open p. N), a web result, What this chat
// changed (the action log with Revert), an answer's Details (when, token
// usage, Revert turn), the edit confirmation (revert and resubmit, continue,
// cancel), an approval's edit page, and a picture full screen with Share.
// A picker or the share sheet opens only once the sheet has gone
// (close(after) and sheets.whenClear).
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useMemo, useState } from "react";
import { Pressable, ScrollView, Switch, TextInput, View } from "react-native";

import { errorMessage } from "../../lib/api/errors";
import { api } from "../../lib/api/instance";
import type { NotebookSource } from "../../lib/api/models";
import { isRevertible, revertTurnWords, turnCounts, type AgentAction, type RevertTurnResponse } from "../../lib/chat/actions";
import { artifactIdOf, chunkLine, citedOriginalTarget, OPEN_HIGHLIGHT_MAX_CHARS, openOriginalLabel } from "../../lib/chat/citationTarget";
import { groupTools } from "../../lib/chat/toolGroups";
import type { ChatMessage } from "../../lib/chat/parts";
import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { ListRow } from "../../ui/ListRow";
import { Markdown } from "../../ui/markdown/Markdown";
import { sheets } from "../../ui/sheets/sheetQueue";
import type { SheetContentProps } from "../../ui/sheets/SheetHost";
import { SheetHeader } from "../../ui/sheets/Sheet";
import { useSheetPages } from "../../ui/sheets/SheetPages";
import { Text } from "../../ui/Text";
import { makeStyles, useTheme } from "../../ui/theme/ThemeProvider";
import { gutter, radius, space, type } from "../../ui/theme/tokens";
import { useToast } from "../../ui/Toast";
import { useDelayedFlag } from "../../ui/useDelayedFlag";
import { formatMessageTimestamp } from "../settings/timestamps";
import { choiceOptions, choiceToSend, choiceValue, DEFAULT_CHOICE, unavailableSentence } from "../settings/models/modelChoice";
import { useAgentTools, useChatModel, useCitedDocument, useDisabledTools, useSourceGuide, type Scope } from "./chatQueries";
import { toolWords } from "./chatWords";
import type { HitlEdit } from "./hitl/HitlContext";

// ------------------------------------------------------------ +
/** No pictures: the server refuses a question that carries any (lib/chat/request.ts), so the sheet offers none. */
type PlusProps = { onUploadSource: () => void };

export function PlusSheet({ props, close }: SheetContentProps<PlusProps>) {
  return (
    <View>
      <SheetHeader title="Add to your message" onClose={() => close()} testID="plus" />
      <ListRow icon="upload" label="Upload as a source" detail="It becomes one of the notebook's sources" onPress={() => close(() => props.onUploadSource())} chevron={false} testID="plus-upload" />
      <ListRow icon="connector" label="MCP connectors" detail="Your connected apps" onPress={() => close(() => router.push("/settings/connectors"))} testID="plus-connectors" />
    </View>
  );
}

// ------------------------------------------------------------ Tools
/**
 * The composer's one tools control (the web's ComposerToolsMenu): every
 * tool the account's chat has, as switches grouped as the web groups them
 * (lib/chat/toolGroups.ts), several on at once. The choice is kept on this
 * phone for every message (lib/chat/disabledTools.ts, sent as
 * `disabled_tools`), and the assistant decides which of the tools left on
 * a question needs: nothing is picked per message.
 */
export function ToolsSheet({ props, close }: SheetContentProps<{ scope: Scope }>) {
  const st = useStyles();
  const agentTools = useAgentTools(props.scope);
  const disabled = useDisabledTools(props.scope);
  const groups = groupTools(agentTools.data ?? []);
  const firstConnector = groups.findIndex((g) => g.connector !== null);
  return (
    <View>
      <SheetHeader title="Tools" onClose={() => close()} testID="tools" />
      <ScrollView style={{ maxHeight: 480 }}>
        {agentTools.isPending ? (
          <Text tone="muted" style={st.pad}>
            Loading tools…
          </Text>
        ) : groups.length === 0 ? (
          <Text tone="muted" style={st.pad}>
            No tools.
          </Text>
        ) : (
          groups.map((g, gi) => (
            <View key={g.key}>
              {gi === firstConnector ? (
                <Text variant="caption" tone="muted" style={st.groupLabel} accessibilityRole="header">
                  YOUR CONNECTIONS
                </Text>
              ) : null}
              {g.connector !== null ? (
                <Pressable onPress={() => disabled.toggleGroup(g.tools)} accessibilityRole="switch" accessibilityLabel={`${g.label}: every action`} aria-checked={!g.tools.every((n) => disabled.disabled.includes(n))} style={st.switchRow} testID={`tools-group-${g.label}`}>
                  <Text variant="label" style={{ flex: 1 }}>
                    {g.label}
                  </Text>
                  <Switch value={!g.tools.every((n) => disabled.disabled.includes(n))} onValueChange={() => disabled.toggleGroup(g.tools)} accessibilityElementsHidden importantForAccessibility="no" />
                </Pressable>
              ) : (
                <Text variant="caption" tone="muted" style={st.groupLabel} accessibilityRole="header">
                  {g.label.toUpperCase()}
                </Text>
              )}
              {g.tools.map((name) => {
                const on = !disabled.disabled.includes(name);
                return (
                  <Pressable key={name} onPress={() => disabled.toggle(name)} accessibilityRole="switch" accessibilityLabel={toolWords(name)} aria-checked={on} style={st.switchRow} testID={`tools-${name}`}>
                    <Text style={{ flex: 1 }}>{toolWords(name)}</Text>
                    <Switch value={on} onValueChange={() => disabled.toggle(name)} accessibilityElementsHidden importantForAccessibility="no" />
                  </Pressable>
                );
              })}
            </View>
          ))
        )}
      </ScrollView>
    </View>
  );
}

// ------------------------------------------------------------ Model
/**
 * The chat model (plan §2.3 "Model picker"): the account's own, picked from
 * the model proxy's names and the account's own connections' models
 * (internal/chat/models.go), with "Server default" for none. A model the
 * proxy no longer offers stays shown as the choice, with a sentence, until
 * another is picked; a refused pick goes back and says why.
 */
export function ModelSheet({ props, close }: SheetContentProps<{ scope: Scope }>) {
  const st = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const { choice, loading, error, choose } = useChatModel(props.scope);
  const [search, setSearch] = useState("");
  const typed = search.trim().toLowerCase();
  const options = choice ? choiceOptions(choice) : [];
  const shown = options.filter((o) => !typed || o.value === DEFAULT_CHOICE || `${o.label} ${o.detail ?? ""}`.toLowerCase().includes(typed));
  const current = choice ? choiceValue(choice) : null;
  const warning = choice ? unavailableSentence(choice) : null;
  const pick = (value: string) => close(() => choose.mutate(choiceToSend(value), { onError: (e) => toast(errorMessage(e, "Couldn't change the model."), { error: true }) }));
  return (
    <View>
      <SheetHeader title="Chat model" onClose={() => close()} testID="model" />
      <Text variant="caption" tone="muted" style={st.pad} testID="model-note">
        Your chat model, in every notebook. You can also change it in More → Models.
      </Text>
      {warning ? (
        <Text variant="small" tone="warning" style={st.pad} accessibilityRole="alert" testID="model-unavailable">
          {warning}
        </Text>
      ) : null}
      <TextInput value={search} onChangeText={setSearch} placeholder="Search chat models" placeholderTextColor={colors.mutedFg} style={[st.search, { color: colors.fg, borderColor: colors.border }]} accessibilityLabel="Search chat models" testID="model-search" />
      <ScrollView style={{ maxHeight: 420 }}>
        {loading ? (
          <Text tone="muted" style={st.pad}>
            Loading models…
          </Text>
        ) : error && !choice ? (
          <Text tone="danger" style={st.pad} testID="model-error">
            {errorMessage(error, "Couldn't load the models.")}
          </Text>
        ) : shown.length <= 1 && typed ? (
          <Text tone="muted" style={st.pad}>
            No matching chat models.
          </Text>
        ) : (
          shown.map((o) => <ModelRow key={o.value || "default"} id={o.value} name={o.label} tag={o.detail} on={current === o.value} onPick={pick} />)
        )}
      </ScrollView>
    </View>
  );
}

function ModelRow({ id, name, tag, on, onPick }: { id: string; name: string; tag?: string; on: boolean; onPick: (id: string) => void }) {
  const st = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable onPress={() => onPick(id)} accessibilityRole="radio" aria-checked={on} accessibilityLabel={[name, tag].filter(Boolean).join(", ")} style={({ pressed }) => [st.pickRow, pressed && { backgroundColor: colors.muted }]} testID={`model-${id || "default"}`}>
      <Icon name="model" size={18} color={colors.mutedFg} />
      <Text style={{ flex: 1 }} numberOfLines={1}>
        {name}
      </Text>
      {tag ? (
        <Text variant="caption" tone="muted" numberOfLines={1}>
          {tag}
        </Text>
      ) : null}
      {on ? <Icon name="check" size={18} color={colors.brandText} /> : null}
    </Pressable>
  );
}

// ------------------------------------------------------------ a citation
type CitationProps = { scope: Scope; notebookId: number; chunkId: number; sources: readonly NotebookSource[] };

export function CitationSheet({ props, close }: SheetContentProps<CitationProps>) {
  const st = useStyles();
  const { colors } = useTheme();
  const pages = useSheetPages<"passage" | "guide">("passage");
  const doc = useCitedDocument(props.scope, props.chunkId);
  const data = doc.data;
  const cited = data?.chunks.find((c) => c.id === props.chunkId) ?? null;
  const source = useMemo(() => props.sources.find((s) => s.kind === "document" && s.target_id === data?.id) ?? null, [props.sources, data?.id]);
  const guide = useSourceGuide(props.scope, props.notebookId, pages.page === "guide" && source ? source.id : null);
  const slow = useDelayedFlag(doc.isPending);
  const slowGuide = useDelayedFlag(guide.isPending);
  const total = data?.total_chunks ?? data?.chunks.length ?? 0;
  const start = data?.chunk_start_index ?? 0;
  const above = start > 0 ? start : 0;
  const below = data ? Math.max(0, total - (start + data.chunks.length)) : 0;
  const open = () => {
    if (!data) return;
    const target = citedOriginalTarget(data, props.chunkId);
    const artifactId = artifactIdOf(data);
    close(() => {
      if (artifactId !== null) {
        router.push({ pathname: "/notebook/[id]/output/[outputId]", params: { id: String(props.notebookId), outputId: String(artifactId) } });
        return;
      }
      router.push({ pathname: "/notebook/[id]/pdf/[documentId]", params: { id: String(props.notebookId), documentId: String(target.documentId), ...(target.initialPage ? { page: String(target.initialPage) } : {}), ...(target.highlightText ? { highlight: target.highlightText.slice(0, OPEN_HIGHLIGHT_MAX_CHARS) } : {}), title: target.title } });
    });
  };
  if (pages.page === "guide" && source) {
    return (
      <View style={st.tall}>
        <SheetHeader title={source.title} onBack={pages.back} onClose={() => close()} testID="citation-guide" />
        <ScrollView contentContainerStyle={st.pad}>
          <Text variant="caption" tone="muted" style={{ textTransform: "uppercase", letterSpacing: 0.5 }}>
            Source guide
          </Text>
          {guide.isPending ? (
            slowGuide ? (
              <Text tone="muted">The guide is being written…</Text>
            ) : null
          ) : guide.data?.summary ? (
            <Markdown text={guide.data.summary} testID="citation-guide-text" />
          ) : (
            <Text tone="muted">No guide is available for this source yet.</Text>
          )}
        </ScrollView>
      </View>
    );
  }
  return (
    <View style={st.tall}>
      <SheetHeader title={data?.title ?? (slow ? "Loading…" : `Chunk #${props.chunkId}`)} onClose={() => close()} testID="citation" />
      {data ? (
        <View style={st.citationBar}>
          {source ? <Button small kind="secondary" label="Summary" onPress={() => pages.push("guide")} testID="citation-summary" /> : null}
          <Button small label={openOriginalLabel(cited?.page_start)} onPress={open} testID="citation-open" accessibilityHint={cited?.page_start ? `Opens the original at page ${cited.page_start}` : "Opens the original"} />
        </View>
      ) : null}
      <ScrollView contentContainerStyle={st.pad} testID="citation-chunks">
        {doc.isPending ? (
          slow ? (
            <Text tone="muted">Loading the passage…</Text>
          ) : null
        ) : doc.error ? (
          <Text tone="danger">The passage could not be loaded.</Text>
        ) : data ? (
          <>
            {above ? <Text variant="caption" tone="muted" style={{ textAlign: "center" }}>{`… ${above} earlier chunk${above === 1 ? "" : "s"} not shown`}</Text> : null}
            {data.chunks.map((chunk) => {
              const isCited = chunk.id === props.chunkId;
              return (
                <View key={chunk.id} style={[st.chunk, { borderColor: isCited ? colors.brand : colors.border, opacity: isCited ? 1 : 0.75 }]} testID={isCited ? "citation-cited" : "citation-chunk"}>
                  <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                    <Text variant="caption" tone="muted">
                      {chunkLine(chunk)}
                    </Text>
                    {isCited ? (
                      <Text variant="caption" tone="brand">
                        Cited passage
                      </Text>
                    ) : null}
                  </View>
                  <Markdown text={chunk.content} />
                </View>
              );
            })}
            {below ? <Text variant="caption" tone="muted" style={{ textAlign: "center" }}>{`… ${below} later chunk${below === 1 ? "" : "s"} not shown`}</Text> : null}
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

// ------------------------------------------------------------ What this chat changed
type ChangesProps = { actions: readonly AgentAction[]; onRevert: (action: AgentAction) => Promise<void> };

/**
 * Everything the agent did in this chat that changed something (the action
 * log, newest first), each with Revert where it can still be undone,
 * confirmed on the next page. A sheet of its own, and a page of an answer's
 * Details (the one-modal rule: a second step is a page of the same sheet).
 */
function ChangesPages({ actions, onRevert, onBack, onDone, testID }: ChangesProps & { onBack?: () => void; onDone: () => void; testID: string }) {
  const st = useStyles();
  const toast = useToast();
  const [confirm, setConfirm] = useState<AgentAction | null>(null);
  const [busy, setBusy] = useState(false);
  const list = [...actions].filter((a) => !a.is_revert_action).sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  if (confirm) {
    return (
      <View>
        <SheetHeader title="Revert this action?" onBack={() => setConfirm(null)} onClose={onDone} testID={`${testID}-confirm`} />
        <View style={st.pad}>
          <Text>{`This will undo ${toolWords(confirm.tool_name)} and add a new entry to the history. Your chat is preserved; only the changes the agent made to your knowledge base or connected apps are rolled back where possible.`}</Text>
          <View style={{ flexDirection: "row", gap: space[2], justifyContent: "flex-end" }}>
            <Button kind="ghost" label="Cancel" disabled={busy} onPress={() => setConfirm(null)} testID="chat-changes-cancel" />
            <Button kind="destructive" label="Revert" busy={busy} feelAs="delete" onPress={() => { setBusy(true); onRevert(confirm).then(() => onDone(), (e) => toast(e instanceof Error && e.message ? e.message : "Failed to revert the action.", { error: true })).finally(() => setBusy(false)); }} testID="chat-changes-revert" />
          </View>
        </View>
      </View>
    );
  }
  // A page of Details is in a short sheet: the list scrolls within it.
  return (
    <View style={onBack ? undefined : st.tall}>
      <SheetHeader title="What this chat changed" onBack={onBack} onClose={onDone} testID={testID} />
      <ScrollView style={onBack ? { maxHeight: 480 } : undefined}>
        {list.length === 0 ? (
          <Text tone="muted" style={st.pad}>
            Nothing yet: the agent made no changes in this chat.
          </Text>
        ) : (
          list.map((a) => {
            const undone = a.reverted_by_action_id !== null && a.reverted_by_action_id !== undefined;
            const detail = [formatMessageTimestamp(a.created_at), a.error ? "failed" : undone ? "reverted" : a.reversible ? "can be reverted" : "not reversible"].join(" · ");
            return <ListRow key={a.id} icon={a.error ? "warning" : undone ? "refresh" : "check"} label={toolWords(a.tool_name)} detail={detail} chevron={isRevertible(a)} onPress={() => isRevertible(a) && setConfirm(a)} testID={`chat-change-${a.id}`} />;
          })
        )}
      </ScrollView>
    </View>
  );
}

export function ChatChangesSheet({ props, close }: SheetContentProps<ChangesProps>) {
  return <ChangesPages actions={props.actions} onRevert={props.onRevert} onDone={() => close()} testID="chat-changes" />;
}

// ------------------------------------------------------------ an answer's Details
type DetailsProps = { message: ChatMessage; actions: readonly AgentAction[]; onRevertTurn: (chatTurnId: string) => Promise<RevertTurnResponse>; onRevert: (action: AgentAction) => Promise<void> };

function formatCost(micros: number): string {
  const dollars = micros / 1_000_000;
  if (dollars >= 1) return `$${dollars.toFixed(2)}`;
  if (dollars >= 0.01) return `$${dollars.toFixed(3)}`;
  if (dollars > 0) return "<$0.001";
  return "$0";
}

export function MessageDetailsSheet({ props, close }: SheetContentProps<DetailsProps>) {
  const st = useStyles();
  const toast = useToast();
  const pages = useSheetPages<"details" | "confirm" | "results" | "changes">("details");
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<RevertTurnResponse | null>(null);
  const usage = props.message.usage as { total_tokens?: number; cost_micros?: number; model_breakdown?: Record<string, { total_tokens?: number; cost_micros?: number; display_name?: string; model_id?: string; provider?: string }> } | undefined;
  const models = usage?.model_breakdown ? Object.entries(usage.model_breakdown) : [];
  const counts = turnCounts(props.actions, props.message.turnId);
  if (pages.page === "confirm" && props.message.turnId) {
    return (
      <View>
        <SheetHeader title="Revert this turn?" onBack={pages.back} onClose={() => close()} testID="message-details-confirm" />
        <View style={st.pad}>
          <Text>{`This will undo ${counts.reversible} of ${counts.total} action${counts.total === 1 ? "" : "s"} from this turn in reverse order. The chat history and any read-only actions are preserved. Some may not be reversible; partial success is normal.`}</Text>
          <View style={{ flexDirection: "row", gap: space[2], justifyContent: "flex-end" }}>
            <Button kind="ghost" label="Cancel" disabled={busy} onPress={pages.back} testID="revert-turn-cancel" />
            <Button
              kind="destructive"
              label={busy ? "Reverting…" : "Revert turn"}
              busy={busy}
              feelAs="delete"
              onPress={() => {
                setBusy(true);
                props
                  .onRevertTurn(props.message.turnId!)
                  .then((r) => {
                    const words = revertTurnWords(r);
                    toast(words.text, { error: !words.ok });
                    if (words.ok) close();
                    else {
                      setResults(r);
                      pages.push("results");
                    }
                  })
                  .catch((e) => toast(e instanceof Error && e.message ? e.message : "Failed to revert the turn.", { error: true }))
                  .finally(() => setBusy(false));
              }}
              testID="revert-turn-confirm"
            />
          </View>
        </View>
      </View>
    );
  }
  if (pages.page === "changes") return <ChangesPages actions={props.actions} onRevert={props.onRevert} onBack={pages.back} onDone={() => close()} testID="chat-changes" />;
  if (pages.page === "results" && results) {
    return (
      <View style={st.tall}>
        <SheetHeader title="Revert results" onClose={() => close()} testID="message-details-results" />
        <Text tone="muted" style={st.pad}>
          Some actions could not be reverted.
        </Text>
        <ScrollView>
          {results.results.map((r) => {
            const ok = r.status === "reverted" || r.status === "already_reverted";
            return <ListRow key={r.action_id} icon={ok ? "check" : "warning"} label={`${toolWords(r.tool_name)} · ${r.status.replace(/_/g, " ")}`} detail={r.error ?? r.message ?? undefined} chevron={false} onPress={() => {}} testID={`revert-result-${r.action_id}`} />;
          })}
        </ScrollView>
      </View>
    );
  }
  return (
    <View>
      <SheetHeader title="Details" onClose={() => close()} testID="message-details" />
      <View style={st.pad}>
        <Text variant="caption" tone="muted">
          Sent
        </Text>
        <Text testID="message-details-time">{formatMessageTimestamp(props.message.createdAt) || "—"}</Text>
        {usage && (usage.total_tokens ?? 0) > 0 ? (
          <>
            <Text variant="caption" tone="muted" style={{ marginTop: space[2] }}>
              Token usage
            </Text>
            {models.length ? (
              models.map(([key, m]) => (
                <Text key={key} testID="message-details-usage">
                  {`${m.display_name ?? m.model_id ?? key}: ${(m.total_tokens ?? 0).toLocaleString()} tokens${m.cost_micros ? ` · ${formatCost(m.cost_micros)}` : ""}`}
                </Text>
              ))
            ) : (
              <Text testID="message-details-usage">{`${(usage.total_tokens ?? 0).toLocaleString()} tokens${usage.cost_micros ? ` · ${formatCost(usage.cost_micros)}` : ""}`}</Text>
            )}
          </>
        ) : null}
        {props.message.turnId && counts.reversible > 0 ? <Button kind="outline" icon="refresh" label={`Revert turn (${counts.reversible}/${counts.total})`} onPress={() => pages.push("confirm")} testID="message-details-revert-turn" style={{ marginTop: space[3] }} /> : null}
      </View>
      <ListRow icon="activity" label="What this chat changed" detail={props.actions.length ? `${props.actions.filter((a) => !a.is_revert_action).length} actions, with Revert where it can be undone` : "Nothing yet"} onPress={() => pages.push("changes")} testID="message-details-changes" />
    </View>
  );
}

// ------------------------------------------------------------ editing a question with changes after it
export type EditChoice = "revert" | "continue" | "cancel";

export function EditConfirmSheet({ props, close }: SheetContentProps<{ reversible: number; total: number; onChoose: (choice: EditChoice) => void }>) {
  const st = useStyles();
  const { reversible, total } = props;
  return (
    <View>
      <SheetHeader title="Edit this message?" onClose={() => close(() => props.onChoose("cancel"))} testID="edit-confirm" />
      <View style={st.pad}>
        <Text>{`This edit drops ${total} message${total === 1 ? "" : "s"} after it from the chat. ${reversible} action${reversible === 1 ? "" : "s"} (file writes, connector changes) can be rolled back. Pick how to handle them before asking again.`}</Text>
        <Button label={`Revert ${reversible} action${reversible === 1 ? "" : "s"} & resubmit`} onPress={() => close(() => props.onChoose("revert"))} testID="edit-confirm-revert" />
        <Button kind="outline" label="Continue without reverting" onPress={() => close(() => props.onChoose("continue"))} testID="edit-confirm-continue" />
        <Button kind="ghost" label="Cancel" onPress={() => close(() => props.onChoose("cancel"))} testID="edit-confirm-cancel" />
      </View>
    </View>
  );
}

// ------------------------------------------------------------ an approval's edit page
export function HitlEditSheet({ props, close }: SheetContentProps<{ edit: HitlEdit }>) {
  const st = useStyles();
  const { colors } = useTheme();
  const { edit } = props;
  const [title, setTitle] = useState(edit.title);
  const [content, setContent] = useState(edit.content);
  const [extra, setExtra] = useState<Record<string, string>>(() => Object.fromEntries((edit.extraFields ?? []).map((f) => [f.key, f.value])));
  return (
    <View style={st.tall}>
      <SheetHeader title={`Edit ${edit.toolName}`} onClose={() => close()} testID="hitl-edit" />
      <ScrollView contentContainerStyle={st.pad} keyboardShouldPersistTaps="handled">
        <Text variant="caption" tone="muted">
          Title
        </Text>
        <TextInput value={title} onChangeText={setTitle} placeholder="Untitled" placeholderTextColor={colors.mutedFg} style={[st.field, { color: colors.fg, borderColor: colors.border }]} accessibilityLabel="Title" testID="hitl-edit-name" />
        {(edit.extraFields ?? []).map((f) => (
          <View key={f.key} style={{ gap: 4 }}>
            <Text variant="caption" tone="muted">
              {f.label}
            </Text>
            <TextInput value={extra[f.key] ?? ""} onChangeText={(v) => setExtra((e) => ({ ...e, [f.key]: v }))} multiline={f.type === "textarea"} keyboardType={f.type === "email" ? "email-address" : "default"} style={[st.field, { color: colors.fg, borderColor: colors.border }]} accessibilityLabel={f.label} testID={`hitl-edit-field-${f.key}`} />
          </View>
        ))}
        <Text variant="caption" tone="muted">
          Content (Markdown)
        </Text>
        <TextInput value={content} onChangeText={setContent} multiline placeholder="Start writing…" placeholderTextColor={colors.mutedFg} style={[st.field, st.content, { color: colors.fg, borderColor: colors.border }]} accessibilityLabel="Content" testID="hitl-edit-content" />
        <View style={{ flexDirection: "row", gap: space[2], justifyContent: "flex-end" }}>
          <Button kind="ghost" label="Cancel" onPress={() => close()} testID="hitl-edit-cancel" />
          <Button label="Save" disabled={!title.trim()} onPress={() => close(() => edit.onSave(title, content, edit.extraFields?.length ? extra : undefined))} testID="hitl-edit-save" />
        </View>
      </ScrollView>
    </View>
  );
}

// ------------------------------------------------------------ a picture full screen
/** A link opened in the browser sheet, once no sheet shows. */
export function openInBrowser(url: string): void {
  sheets.whenClear(() => void WebBrowser.openBrowserAsync(url).catch(() => {}));
}

export { api as chatApi };

const useStyles = makeStyles((c) => ({
  pad: { paddingHorizontal: gutter, paddingVertical: space[3], gap: space[3] },
  tall: { flex: 1, minHeight: 0 },
  groupLabel: { paddingHorizontal: gutter, paddingTop: space[3], paddingBottom: space[1], letterSpacing: 0.5 },
  switchRow: { flexDirection: "row", alignItems: "center", gap: space[3], minHeight: 48, paddingHorizontal: gutter },
  pickRow: { flexDirection: "row", alignItems: "center", gap: space[3], minHeight: 48, paddingHorizontal: gutter },
  search: { ...type.body, marginHorizontal: gutter, marginBottom: space[2], borderWidth: 1, borderRadius: radius.sm, paddingHorizontal: space[3], paddingVertical: space[2], minHeight: 44 },
  citationBar: { flexDirection: "row", gap: space[2], justifyContent: "flex-end", paddingHorizontal: gutter, paddingTop: space[2] },
  chunk: { borderWidth: 1, borderRadius: radius.md, padding: space[3], gap: space[2], backgroundColor: c.card },
  field: { ...type.body, borderWidth: 1, borderRadius: radius.sm, paddingHorizontal: space[3], paddingVertical: space[2], minHeight: 44, backgroundColor: c.card },
  content: { minHeight: 200, textAlignVertical: "top" },
}));
