// The question box, at the foot of Chat and on the keyboard while it is up
// (the notebook's KeyboardRoom, ui/KeyboardRoom.tsx), the web's composer
// (components/assistant-ui/thread.tsx):
//
// - the text (up to COMPOSER_MAX_LINES lines, then it scrolls), kept as the
//   chat's draft on this phone DRAFT_SAVE_MS after the last keystroke;
// - @ opens the notebook's sources in a panel docked above the box; a pick
//   puts `@Title` in the text and the mention goes with the question
//   (lib/chat/mentions.ts); / opens the saved prompts (lib/chat/prompts.ts);
// - the pictures of a question being edited, shown as thumbs with Remove
//   (lib/chat/images.ts); none are sent and none can be added, since the
//   server refuses a question that carries any (lib/chat/request.ts);
// - Tools: which tools the assistant may use, switched on and off in the
//   Tools sheet, several at a time, and kept on this phone for every message
//   (sent as disabled_tools; the assistant decides which a question needs);
//   Model: the account's chat model; +: upload a source, MCP connectors;
// - Send, or Stop while a turn runs (here or on any other device), a
//   disabled "Stopping…" once pressed until the thread is idle;
// - offline, Send is off and the text is kept (decision 14: nothing paid is
//   ever queued); a question the server did not take comes back into the
//   box (the engine's draft); while a question card waits, the box is off;
//   "Chat is unavailable right now" when the account has no chat model;
// - Edit: the last question's text and pictures back in the box, with
//   Update and Cancel.
//
// A keystroke redraws only this box. Nothing focuses it: the keyboard comes
// up only when the box is tapped (a pick from the @ or / panel leaves it as
// it is: the panel keeps its taps, keyboardShouldPersistTaps). +, Tools and
// Model open sheets, and every sheet puts the keyboard away first
// (features/sheets/catalog.ts, openSheet).
import { Image } from "expo-image";
import { router } from "expo-router";
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { Platform, Pressable, ScrollView, TextInput, View } from "react-native";

import { draftToRestore, draftWriter, loadDraft } from "../../lib/chat/drafts";
import { imageUri, type Attachment } from "../../lib/chat/images";
import { insertMention, mentionsInText, mentionTrigger, sourceMention } from "../../lib/chat/mentions";
import { applyPrompt, filterPrompts, promptTrigger } from "../../lib/chat/prompts";
import type { Mention, TurnOptions } from "../../lib/chat/request";
import type { NotebookSource } from "../../lib/api/models";
import { useOnline } from "../../lib/net/net";
import { feel } from "../../ui/haptics";
import { Icon } from "../../ui/Icon";
import { IconButton } from "../../ui/IconButton";
import { Text } from "../../ui/Text";
import { makeStyles, useTheme } from "../../ui/theme/ThemeProvider";
import { MAX_FONT_SCALE, radius, space, type } from "../../ui/theme/tokens";
import { openSheet } from "../sheets/catalog";
import { usePrompts, type Scope } from "./chatQueries";
import { takeComposerPrefill } from "./composerPrefill";
import { SuggestionPanel } from "./SuggestionPanel";

/** The box grows to 6 lines, then scrolls. docs/limits.md, "Chat". */
export const COMPOSER_MAX_LINES = 6;

/** What the pane may do with the box. Never focus it: the keyboard comes up
 * only from a tap on the box itself (ui/KeyboardRoom.tsx). */
export type ComposerHandle = {
  /** Put a question in the box (a follow-up, a source guide's question, Explain). */
  setText: (text: string) => void;
  getText: () => string;
};

export type SendOptions = Pick<TurnOptions, "mentions" | "images">;

export type EditState = { questionId: number; text: string; images: Attachment[]; mentions: Mention[] };

export type ComposerProps = {
  testID?: string;
  ref?: Ref<ComposerHandle>;
  scope: Scope;
  /** The notebook whose chat this is: text another screen left for it starts the box (composerPrefill.ts). */
  notebookId?: number;
  threadId: number | null;
  /** The notebook's sources, for @ (only those switched on). */
  sources: readonly NotebookSource[];
  /** The chat may take a question now (loaded, no turn running, no approval waiting). */
  canSend?: boolean;
  running?: boolean;
  stopping?: boolean;
  onSend?: (text: string, options: SendOptions) => void;
  onStop?: () => void;
  /** A question handed back (not sent): put in the box when the box is empty. */
  draft?: string | null;
  /** The account has no chat model: the sentence shown instead of Send. */
  unavailable?: string | null;
  /** A question card waits above the box: the box is off meanwhile. */
  blocked?: boolean;
  /** Editing the last question: Update and Cancel instead of Send. */
  editing?: EditState | null;
  onUpdate?: (edit: EditState, text: string, options: SendOptions) => void;
  onCancelEdit?: () => void;
  /** + → Upload as a source. */
  onUploadSource?: () => void;
  /** The account has System Instructions: the "Instructions applied" mark (the web's InstructionsAppliedBadge). */
  instructions?: boolean;
};

export function Composer({ testID = "composer", ref, scope, notebookId, threadId, sources, canSend = false, running = false, stopping = false, onSend, onStop, draft = null, unavailable = null, blocked = false, editing = null, onUpdate, onCancelEdit, onUploadSource, instructions = false }: ComposerProps) {
  const st = useStyles();
  const { colors, scheme } = useTheme();
  const online = useOnline();
  const input = useRef<TextInput>(null);
  // Text another screen left for this chat ("Create via chat" on the Automations tab) starts the box;
  // a saved draft fills it only when it is empty (below).
  const [text, setText] = useState(() => takeComposerPrefill(notebookId) ?? "");
  // The latest text for the imperative handle and the draft's load (refs are not read while rendering).
  const textRef = useRef("");
  useEffect(() => {
    textRef.current = text;
  }, [text]);
  const [mentions, setMentions] = useState<Mention[]>([]);
  const [images, setImages] = useState<Attachment[]>([]);
  const prompts = usePrompts(scope);
  // The chat's draft writer, armed once the saved draft was read (so an empty box never erases it first).
  const writer = useRef<{ w: ReturnType<typeof draftWriter>; ready: boolean } | null>(null);

  // The chat's draft: read when the chat opens, written DRAFT_SAVE_MS after the last keystroke, at once on leaving.
  useEffect(() => {
    writer.current = null;
    if (!scope.accountId || !threadId) return;
    const w = { w: draftWriter(scope.accountId, threadId), ready: false };
    writer.current = w;
    let live = true;
    loadDraft(scope.accountId, threadId).then((saved) => {
      if (!live) return;
      if (saved && !textRef.current) setText(saved);
      w.ready = true;
    });
    return () => {
      live = false;
      w.w.flush();
    };
  }, [scope.accountId, threadId]);
  useEffect(() => {
    if (writer.current?.ready) writer.current.w.changed(text);
  }, [text]);
  useImperativeHandle(ref, () => ({ setText, getText: () => textRef.current }));

  // A handed-back question goes into the box once, when it arrives (state adjusted while rendering, not in an effect):
  // its text only into an empty box, so nothing typed since is lost.
  const [seenDraft, setSeenDraft] = useState<string | null>(null);
  if (draft !== seenDraft) {
    setSeenDraft(draft);
    if (draft) {
      const back = draftToRestore({ isEmpty: !text.trim() }, { text: draft });
      if (back.text) setText(back.text);
    }
  }
  // Edit: the question's text, pictures and mentions take the box over; Cancel puts back what was typed.
  const [editSeen, setEditSeen] = useState<EditState | null>(null);
  const [kept, setKept] = useState<{ text: string; images: Attachment[]; mentions: Mention[] } | null>(null);
  if (editing !== editSeen) {
    setEditSeen(editing);
    if (editing) {
      setKept({ text, images, mentions });
      setText(editing.text);
      setImages(editing.images);
      setMentions(editing.mentions);
    } else if (kept) {
      setText(kept.text);
      setImages(kept.images);
      setMentions(kept.mentions);
      setKept(null);
    }
  }

  const mentionAt = mentionTrigger(text, mentions);
  const promptAt = mentionAt ? null : promptTrigger(text);
  const enabledSources = sources.filter((s) => s.enabled);
  const query = (mentionAt?.query ?? "").trim().toLowerCase();
  const sourceItems = enabledSources
    .filter((s) => !query || s.title.toLowerCase().includes(query))
    .map((s) => ({ key: `${s.kind}:${s.target_id}`, label: s.title, icon: s.kind === "folder" ? ("folder" as const) : ("document" as const), selected: mentions.some((m) => m.id === s.target_id && m.kind === (s.kind === "folder" ? "folder" : "doc")) }));
  const promptItems = [...filterPrompts(prompts.data ?? [], promptAt?.query ?? "").map((p) => ({ key: String(p.id), label: p.name, icon: "studio" as const })), { key: "create", label: "Create a prompt", icon: "plus" as const, muted: true }];

  const pickSource = (key: string) => {
    const source = enabledSources.find((s) => `${s.kind}:${s.target_id}` === key);
    if (!source || !mentionAt) return;
    const mention = sourceMention(source);
    setText(insertMention(text, mentionAt, mention));
    setMentions((m) => (m.some((x) => x.id === mention.id && x.kind === mention.kind) ? m : [...m, mention]));
  };
  const pickPrompt = (key: string) => {
    if (!promptAt) return;
    if (key === "create") {
      // "Create a prompt": the My prompts page (the web goes to its prompts settings).
      setText(text.slice(0, promptAt.start));
      router.push("/you/prompts");
      return;
    }
    const prompt = (prompts.data ?? []).find((p) => String(p.id) === key);
    if (!prompt) return;
    setText(applyPrompt(text, promptAt, prompt.prompt));
  };

  const hasText = !!text.trim();
  const ready = online && canSend && !blocked && !unavailable && (hasText || images.length > 0);
  const send = () => {
    if (!ready) return;
    feel("send");
    const q = text;
    const options: SendOptions = { mentions: mentionsInText(q, mentions), images: images.map(({ media_type, data }) => ({ media_type, data })) };
    if (editing) {
      onUpdate?.(editing, q, options);
    } else {
      onSend?.(q, options);
    }
    setText("");
    setMentions([]);
    setImages([]);
    writer.current?.w.flush();
  };
  const hint = !online ? "No connection; your text is kept" : unavailable ? unavailable : blocked ? "Answer the questions above first" : !canSend ? "The chat is not ready" : undefined;

  return (
    <View style={st.wrap} testID={testID}>
      {mentionAt ? <SuggestionPanel heading="Sources in this notebook" items={sourceItems} loading={false} emptyText={query ? "No source matches" : "This notebook has no sources to mention yet."} onPick={pickSource} testID="composer-mentions" /> : null}
      {promptAt ? <SuggestionPanel heading="Saved prompts" items={promptItems} loading={prompts.isPending} emptyText={prompts.error ? "Couldn't load your prompts." : "No matching prompts"} onPick={pickPrompt} testID="composer-prompts" /> : null}
      {unavailable ? (
        <Text variant="caption" tone="warning" style={st.line} testID="composer-unavailable" accessibilityLiveRegion="polite">
          {unavailable}
        </Text>
      ) : online ? null : (
        <Text variant="caption" tone="warning" style={st.line} testID="composer-offline" accessibilityLiveRegion="polite">
          No connection; your text is kept.
        </Text>
      )}
      {editing ? (
        <Text variant="caption" tone="muted" style={st.line} testID="composer-editing">
          Editing your question: Update asks it again.
        </Text>
      ) : null}
      <View style={st.box}>
        {images.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.thumbs} keyboardShouldPersistTaps="handled" testID="composer-images">
            {images.map((a, i) => (
              <View key={`${a.name}-${i}`} style={st.thumb}>
                <Image source={{ uri: imageUri(a) }} style={st.thumbImg} contentFit="cover" accessibilityLabel={a.name} />
                <Pressable style={[st.remove, { backgroundColor: colors.primary, borderColor: colors.card }]} onPress={() => setImages((list) => list.filter((_, j) => j !== i))} accessibilityRole="button" accessibilityLabel={`Remove picture ${i + 1}`} hitSlop={12} testID="composer-image-remove">
                  <Icon name="close" size={12} color={colors.primaryFg} />
                </Pressable>
              </View>
            ))}
          </ScrollView>
        ) : null}
        <TextInput
          ref={input}
          testID="composer-input"
          value={text}
          onChangeText={setText}
          placeholder="Ask, or use / and @"
          placeholderTextColor={colors.mutedFg}
          multiline
          editable={!blocked}
          maxFontSizeMultiplier={MAX_FONT_SCALE}
          keyboardAppearance={scheme}
          accessibilityLabel="Question"
          accessibilityHint="Type @ to mention a source, / for a saved prompt"
          style={[st.input, { color: colors.fg, maxHeight: type.body.lineHeight * COMPOSER_MAX_LINES + space[2] * 2 }, Platform.OS === "web" && st.noOutline]}
        />
        <View style={st.row}>
          <IconButton icon="plus" label="Upload a source, connectors" disabled={running || blocked} onPress={() => openSheet("plus", { onUploadSource: () => onUploadSource?.() })} testID="composer-plus" />
          <Chip icon="tools" label="Tools" onPress={() => openSheet("tools", { scope })} testID="composer-tools" />
          <Chip icon="model" label="Model" onPress={() => openSheet("model", { scope })} testID="composer-model" />
          {instructions ? <InstructionsBadge /> : null}
          <View style={st.grow} />
          {editing ? <IconButton icon="close" label="Cancel editing" onPress={() => onCancelEdit?.()} testID="composer-cancel-edit" /> : null}
          {running ? (
            <Pressable testID="composer-stop" accessibilityRole="button" accessibilityLabel={stopping ? "Stopping" : "Stop"} aria-disabled={stopping} disabled={stopping} onPress={() => { feel("stop"); onStop?.(); }} style={[st.stop, { borderColor: colors.border, opacity: stopping ? 0.6 : 1 }]}>
              <Icon name="stop" size={18} />
              <Text variant="label">{stopping ? "Stopping…" : "Stop"}</Text>
            </Pressable>
          ) : (
            <Pressable testID="composer-send" accessibilityRole="button" accessibilityLabel={editing ? "Update" : "Send"} accessibilityHint={hint} aria-disabled={!ready} disabled={!ready} onPress={send} style={[st.send, { backgroundColor: ready ? colors.primary : colors.muted }]}>
              <Icon name={editing ? "check" : "send"} size={20} color={ready ? colors.primaryFg : colors.mutedFg} />
            </Pressable>
          )}
        </View>
      </View>
    </View>
  );
}

/**
 * Standing instructions shape these answers (the account's, or the
 * notebook's own): a quiet mark in
 * the box's row (the web's InstructionsAppliedBadge, compact as on the
 * web's phone layout); a tap opens More → System instructions.
 */
function InstructionsBadge() {
  const st = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable
      testID="composer-instructions"
      accessibilityRole="button"
      accessibilityLabel="Instructions applied"
      accessibilityHint="Answers here follow your style guidance (tone, audience, format). They still come only from your sources, with citations. Opens the instructions."
      onPress={() => router.push("/settings/instructions")}
      style={({ pressed }) => [st.badge, pressed && st.chipPressed]}
    >
      <Icon name="instructions" size={14} color={colors.mutedFg} />
    </Pressable>
  );
}

function Chip({ icon, label, onPress, selected, testID }: { icon: "tools" | "model"; label: string; onPress: () => void; selected?: boolean; testID: string }) {
  const st = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} aria-selected={!!selected} onPress={() => { feel("choice"); onPress(); }} style={({ pressed }) => [st.chip, selected && { backgroundColor: colors.muted, borderColor: colors.fg }, pressed && st.chipPressed]}>
      <Icon name={icon} size={16} />
      <Text variant="small">{label}</Text>
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  wrap: { paddingHorizontal: space[3], paddingTop: space[2], paddingBottom: space[2], backgroundColor: c.bg },
  line: { paddingHorizontal: space[2], paddingBottom: space[1] },
  box: { borderRadius: radius.lg + 4, borderWidth: 1, borderColor: c.border, backgroundColor: c.card, paddingTop: space[1] },
  input: { ...type.body, paddingHorizontal: space[4], paddingVertical: space[2], minHeight: 44 },
  // The browser build draws a focus ring round the field; the box around it is the field's frame.
  noOutline: { outlineWidth: 0, outlineStyle: "solid" },
  row: { flexDirection: "row", alignItems: "center", gap: space[1], paddingHorizontal: space[1], paddingBottom: space[1] },
  grow: { flex: 1 },
  chip: { flexDirection: "row", alignItems: "center", gap: space[1], minHeight: 36, paddingHorizontal: space[3], borderRadius: radius.pill, borderWidth: 1, borderColor: c.border },
  chipPressed: { backgroundColor: c.muted },
  badge: { width: 36, height: 36, borderRadius: radius.pill, borderWidth: 1, borderColor: c.border, alignItems: "center", justifyContent: "center", backgroundColor: c.panel },
  send: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", marginRight: space[1] },
  stop: { flexDirection: "row", alignItems: "center", gap: space[1], minHeight: 44, paddingHorizontal: space[3], borderRadius: radius.pill, borderWidth: 1, marginRight: space[1] },
  thumbs: { gap: space[2], paddingHorizontal: space[3], paddingTop: space[1], paddingBottom: space[2] },
  thumb: { width: 64, height: 64 },
  thumbImg: { width: 64, height: 64, borderRadius: radius.md, backgroundColor: c.muted },
  remove: { position: "absolute", top: -6, right: -6, width: 22, height: 22, borderRadius: 11, alignItems: "center", justifyContent: "center", borderWidth: 2 },
}));
