// The Chat pane (plan §2.3): the conversation (live and saved answers drawn
// alike, with their steps, cards, citations and actions), the welcome with
// its suggested questions, the approvals and questions the turn waits on,
// the line saying why a question was not taken, and the question box at the
// foot (on the keyboard while it is up). Everything it shows comes from the
// thread's chat engine (lib/chat/engine.ts, features/chat/chatStore.ts); the
// pane draws it and wires the sheets (a citation, Details, What this chat
// changed, the edit confirmation), Save to note, Download, Regenerate and Edit.
//
// The conversation is the FlashList of spike S10 (list/MessageList.tsx): it
// opens at the end, never follows a growing answer (plan §3.4: "Jump to
// latest" appears instead), and a question just sent goes to the top of the
// view with room below it for its answer. "Answer finished" or "Stopped" is
// said once to a screen reader, never the answer token by token. Wide
// screens (an iPad) keep the conversation to CHAT_MAX_WIDTH, centred.
//
// The keyboard: the room for it is the notebook's (NotebookScreen.tsx: React
// Native's KeyboardAvoidingView directly in the page, ui/KeyboardRoom.tsx), so
// the box sits on the keyboard with the conversation above it and the pane
// switch where it was. The keyboard comes up only from a tap on the box:
// nothing here focuses it (Edit puts the question back in the box and leaves
// the keyboard as it is). A drag of the conversation, or of the welcome, puts
// it away (DRAG_DISMISS), and so does any sheet opening (openSheet).
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, Pressable, ScrollView, View, useWindowDimensions } from "react-native";

import { api } from "../../lib/api/instance";
import type { Notebook, NotebookSource } from "../../lib/api/models";
import { downstreamOfEdit, markReverted, revertAction, revertTurn, type AgentAction } from "../../lib/chat/actions";
import { canSend, isRunning, type ChatEngine, type ChatState, type Phase } from "../../lib/chat/engine";
import { decisionsFor, isStructuredQuestion, parseStructuredQuestion, type HitlDecision } from "../../lib/chat/hitl";
import { imageFromDataUrl, type Attachment } from "../../lib/chat/images";
import { noteFromAnswer } from "../../lib/chat/noteFromAnswer";
import { answerText, type ChatMessage } from "../../lib/chat/parts";
import { deviceTimeZone, type Mention, type ResumeDecision } from "../../lib/chat/request";
import { fetchAndShare } from "../../lib/files/download";
import type { CitationToken } from "../../lib/render/citations";
import { Icon } from "../../ui/Icon";
import { IconButton } from "../../ui/IconButton";
import { DRAG_DISMISS } from "../../ui/KeyboardRoom";
import { Text } from "../../ui/Text";
import { makeStyles, useTheme } from "../../ui/theme/ThemeProvider";
import { gutter, radius, space } from "../../ui/theme/tokens";
import { useToast } from "../../ui/Toast";
import { openSheet } from "../sheets/catalog";
import { keepAnswer, refreshNotes } from "../notes/noteActions";
import { useAccountScope } from "../settings/account";
import { useAccountSettings } from "../settings/queries";
import { askNotebook, registerAsk } from "./askBridge";
import { useChatSuggestions, useDisabledTools, useLlmSetupStatus, useThreadActions, type Scope } from "./chatQueries";
import { useChatState } from "./chatStore";
import { openInBrowser } from "./ChatSheets";
import { Composer, type ComposerHandle, type EditState, type SendOptions } from "./Composer";
import { QuestionChips } from "./Followups";
import { HitlContext, type HitlApi } from "./hitl/HitlContext";
import { MessageList, type MessageListHandle } from "./list/MessageList";
import { StructuredQuestions } from "./hitl/StructuredQuestions";
import { answerPdfPath, PDF_FILE } from "./answerPdf";
import { MessageView } from "./MessageView";

/** An answer that waits on nothing. */
const NO_PENDING: readonly never[] = [];

/** On a wide screen the conversation is at most this wide, centred: 760 pt (the web's 42 rem). docs/limits.md, "Interface". */
export const CHAT_MAX_WIDTH = 760;

export type ChatHandle = { engine: ChatEngine | null; loading: boolean; failed: boolean };

const GUIDED_STARTS = [
  { label: "Learn about a new topic", icon: "notebooks" as const, prompt: "I want to learn about a new topic. Ask me which topic and how much I already know, then guide me through it step by step and suggest sources worth adding to this notebook." },
  { label: "Create something new", icon: "studio" as const, prompt: "I want to create something new. Ask me what I want to make (for example a report, a presentation, a study guide or a plan) and who it is for, then help me outline it and gather the sources it needs." },
  { label: "Make progress on a project", icon: "automations" as const, prompt: "I want to make progress on a project. Ask me what the project is, where it stands and what is blocking me, then suggest concrete next steps and what sources would help." },
];

export function ChatPane({ notebookId, notebook, sources, chat }: { notebookId: number; notebook?: Notebook; sources: readonly NotebookSource[]; chat?: ChatHandle }) {
  const st = useStyles();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { width } = useWindowDimensions();
  const { accountId } = useAccountScope();
  const scope: Scope = useMemo(() => ({ accountId }), [accountId]);
  // The account's standing chat instructions: the composer says when they shape the answers.
  const settings = useAccountSettings();
  const engine = chat?.engine ?? null;
  const state = useChatState(engine);
  const threadId = engine?.threadId ?? null;
  const list = useRef<MessageListHandle>(null);
  const composer = useRef<ComposerHandle>(null);
  // A question was sent from here: the latest question goes to the top of the view, its answer below it (once per question).
  const [pins, setPins] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [editing, setEditing] = useState<EditState | null>(null);
  const [savedNotes, setSavedNotes] = useState<Set<string>>(new Set());
  const [savingNote, setSavingNote] = useState<string | null>(null);
  const [downloading, setDownloading] = useState<string | null>(null);
  const staged = useRef(new Map<string, HitlDecision>());
  const disabledTools = useDisabledTools(scope);
  const llm = useLlmSetupStatus(scope);
  const { actions, set: setActions, refresh: refreshActions } = useThreadActions(scope, threadId);
  const hasSources = (notebook?.enabled_source_count ?? notebook?.source_count ?? 0) > 0;
  const messages = useMemo(() => state?.messages ?? [], [state?.messages]);
  const running = state ? isRunning(state) : false;
  const idle = !!state && canSend(state);
  const phase = state?.phase ?? "idle";

  useAnnouncements(phase);

  // A turn ended: the action log may have grown; the notebook's notes too (Save to note).
  const lastPhase = useRef<Phase>(phase);
  useEffect(() => {
    const was = lastPhase.current;
    lastPhase.current = phase;
    if ((phase === "settled" || phase === "failed") && was !== phase) {
      refreshActions();
      staged.current.clear();
      setSubmitting(false);
    }
  }, [phase, refreshActions]);

  const send = useCallback(
    (text: string, options: SendOptions) => {
      if (!engine) return;
      setPins((n) => n + 1);
      void engine.send(text, { ...options, disabledTools: disabledTools.disabled });
    },
    [engine, disabledTools.disabled],
  );

  // A question from elsewhere (a follow-up, a source guide, Explain): sent at once, or put in the box while an answer is written.
  const ask = useCallback(
    (question: string) => {
      if (engine && canSend(engine.getState())) send(question, { mentions: [], images: [] });
      else composer.current?.setText(question);
    },
    [engine, send],
  );
  useEffect(() => registerAsk(notebookId, ask), [notebookId, ask]);

  // ---- approvals and questions (lib/chat/hitl.ts)
  const submitDecisions = useCallback(
    (decisions: ResumeDecision[]) => {
      if (!engine) return;
      setSubmitting(true);
      setPins((n) => n + 1);
      void engine.answer(decisions, { disabledTools: disabledTools.disabled }).finally(() => {
        staged.current.clear();
        setSubmitting(false);
      });
    },
    [engine, disabledTools.disabled],
  );
  const hitl = useMemo<HitlApi>(
    () => ({
      threadId,
      decide: (toolCallId, decision) => {
        staged.current.set(toolCallId, decision);
        const all = decisionsFor(state?.pending ?? [], staged.current, null);
        if (all) submitDecisions(all);
      },
      respond: (interruptId, response) => {
        staged.current.set(interruptId, response as unknown as HitlDecision);
        const all = decisionsFor(state?.pending ?? [], staged.current, null);
        if (all) submitDecisions(all);
      },
      staged: (toolCallId) => staged.current.get(toolCallId),
      submitting,
      openEdit: (edit) => openSheet("hitl-edit", { edit }),
    }),
    [threadId, state?.pending, submitDecisions, submitting],
  );
  const questions = (state?.pending ?? []).filter(isStructuredQuestion);

  // ---- citations
  const onCitation = useCallback(
    (token: CitationToken) => {
      if (token.kind === "url") openInBrowser(token.url);
      // A scraper run's citation ("run_…") came from the old server; there is no run to show any more.
      // An email's or app's chip opens its own sheet (ui/markdown/CitationChip.tsx), so it never comes here.
      else if (token.kind === "run" || token.kind === "source") return;
      else if (!token.isDocsChunk && token.chunkId > 0) openSheet("citation", { scope, notebookId, chunkId: token.chunkId, sources });
    },
    [scope, notebookId, sources],
  );

  // ---- the action log
  const onRevert = useCallback(
    async (action: AgentAction) => {
      if (!threadId) return;
      const r = await revertAction(api, threadId, action.id);
      setActions(markReverted(actions, action.id, r.new_action_id ?? null));
      toast(r.message || "Action reverted.");
      refreshActions();
    },
    [threadId, actions, setActions, refreshActions, toast],
  );
  const onRevertTurn = useCallback(
    async (chatTurnId: string) => {
      if (!threadId) throw new Error("No chat");
      const r = await revertTurn(api, threadId, chatTurnId);
      let next = actions;
      for (const row of r.results) if (row.status === "reverted" || row.status === "already_reverted") next = markReverted(next, row.action_id, row.new_action_id ?? null);
      setActions(next);
      refreshActions();
      return r;
    },
    [threadId, actions, setActions, refreshActions],
  );

  // ---- an answer's actions
  // The PDF is typeset by the server from the saved answer (a few seconds), then offered to the share sheet.
  const onDownload = useCallback(
    (m: ChatMessage) => {
      if (!threadId || !m.dbId || downloading) return;
      setDownloading(m.id);
      fetchAndShare(answerPdfPath(threadId, m.dbId, deviceTimeZone()), "Answer.pdf", PDF_FILE)
        .catch((e) => toast(e instanceof Error && e.message ? e.message : PDF_FILE.failed, { error: true }))
        .finally(() => setDownloading(null));
    },
    [threadId, downloading, toast],
  );
  const onSaveToNote = useCallback(
    (m: ChatMessage) => {
      if (!scope.accountId || !threadId || savingNote) return;
      const { title, content } = noteFromAnswer(answerText(m.parts));
      setSavingNote(m.id);
      // Filed in this chat's notebook and linked back to the answer (thread and message), as the website keeps it.
      keepAnswer({ title: title || "New note", content, notebookId, threadId, messageId: m.dbId ?? undefined })
        .then(() => {
          setSavedNotes((s) => new Set(s).add(m.id));
          toast("Saved to a note");
          if (scope.accountId) refreshNotes(queryClient, scope.accountId, notebookId);
        })
        .catch(() => toast("Couldn't save the note.", { error: true }))
        .finally(() => setSavingNote(null));
    },
    [scope, threadId, notebookId, savingNote, toast, queryClient],
  );
  const onRegenerate = useCallback(() => {
    if (!engine) return;
    setPins((n) => n + 1);
    void engine.regenerate({ disabledTools: disabledTools.disabled });
  }, [engine, disabledTools.disabled]);
  const onEdit = useCallback((m: ChatMessage) => {
    if (!m.dbId) return;
    const images = m.parts.flatMap((p): Attachment[] => {
      if (p.type !== "image") return [];
      const img = imageFromDataUrl(p.image);
      return img ? [{ ...img, name: "picture.jpg" }] : [];
    });
    const mentions = (m.mentionInfos ?? []).filter((x): x is Mention => x.kind === "doc" || x.kind === "folder");
    setEditing({ questionId: m.dbId, text: answerText(m.parts), images, mentions });
  }, []);
  const onUpdate = useCallback(
    (edit: EditState, text: string, options: SendOptions) => {
      if (!engine) return;
      setEditing(null);
      const go = (revertActions: boolean) => {
        setPins((n) => n + 1);
        void engine.regenerate({ questionId: edit.questionId, editedQuery: text, revertActions, images: options.images, mentions: options.mentions, disabledTools: disabledTools.disabled });
      };
      const downstream = downstreamOfEdit(messages, edit.questionId, actions);
      if (downstream.reversible === 0) go(false);
      else openSheet("edit-confirm", { reversible: downstream.reversible, total: downstream.total, onChoose: (choice) => choice !== "cancel" && go(choice === "revert") });
    },
    [engine, messages, actions, disabledTools.disabled],
  );
  const onDetails = useCallback((m: ChatMessage) => openSheet("message-details", { message: m, actions, onRevertTurn, onRevert }), [actions, onRevertTurn, onRevert]);


  const onAsk = useCallback((q: string) => askNotebook(notebookId, q), [notebookId]);

  const unavailable = llm.data && llm.data.status !== "ready" ? "Chat is unavailable right now. Please try again shortly." : null;
  const lastAnswer = [...messages].reverse().find((m) => m.role === "assistant")?.id ?? null;
  const lastQuestion = [...messages].reverse().find((m) => m.role === "user")?.id ?? null;
  const runningId = running ? messages[messages.length - 1]?.id : null;
  const wide = width >= CHAT_MAX_WIDTH + gutter * 2;
  const pending = state?.pending ?? NO_PENDING;
  const renderMessage = (m: ChatMessage) => (
    // The latest answer is named for tests and screen readers alike: in a list that recycles rows, the last one drawn is not always the last one.
    <View key={m.id} style={wide ? st.wide : undefined} testID={m.id === lastAnswer ? "chat-latest-answer" : undefined}>
      <MessageView
        message={m}
        scope={scope}
        notebookId={notebookId}
        running={m.id === runningId && m.role === "assistant"}
        startedAt={state?.startedAt ?? null}
        isLastAnswer={m.id === lastAnswer}
        isLastQuestion={m.id === lastQuestion}
        idle={idle}
        pending={m.id === lastAnswer ? pending : NO_PENDING}
        actions={actions}
        streaming={m.id === runningId && phase === "streaming"}
        onCitation={onCitation}
        onRevert={onRevert}
        onRegenerate={onRegenerate}
        onEdit={onEdit}
        onDetails={onDetails}
        onDownload={onDownload}
        onSaveToNote={onSaveToNote}
        onAsk={onAsk}
        savedNote={savedNotes.has(m.id)}
        savingNote={savingNote === m.id}
        downloading={downloading === m.id}
      />
    </View>
  );
  return (
    <HitlContext.Provider value={hitl}>
      <View style={st.fill} testID="pane-chat">
        {messages.length ? (
          <MessageList ref={list} messages={messages} renderMessage={renderMessage} pinnedId={pins ? lastQuestion : null} pinToken={pins} testID="chat-list" />
        ) : (
          <ScrollView style={st.fill} contentContainerStyle={[st.welcome, wide && st.wide]} keyboardShouldPersistTaps="handled" keyboardDismissMode={DRAG_DISMISS} testID="chat-list">
            <Welcome scope={scope} notebookId={notebookId} notebook={notebook} hasSources={hasSources} loading={!!chat?.loading || (!!engine && !state?.loaded)} failed={!!chat?.failed} onAsk={ask} />
          </ScrollView>
        )}
        {state?.notice ? <Notice state={state} onDismiss={() => engine?.dismissNotice()} /> : null}
        {questions.map((p) => {
          const data = parseStructuredQuestion(p.data);
          return data ? <StructuredQuestions key={p.interruptId} pending={p} data={data} /> : null;
        })}
        <Composer
          notebookId={notebookId}
          ref={composer}
          scope={scope}
          threadId={threadId}
          sources={sources}
          canSend={!!state && canSend(state)}
          running={running}
          stopping={!!state?.stopping}
          onSend={send}
          onStop={() => void engine?.stop()}
          draft={state?.draft ?? null}
          unavailable={unavailable}
          blocked={questions.length > 0}
          editing={editing}
          onUpdate={onUpdate}
          onCancelEdit={() => setEditing(null)}
          onUploadSource={() => openSheet("add-sources", { notebookId })}
          instructions={!!settings.data?.chat_instructions.trim() || !!notebook?.chat_instructions?.trim()}
        />
      </View>
    </HitlContext.Provider>
  );
}

/** An empty chat: the notebook's name and sources, then three questions from its sources, or three guided starts (the web's NotebookWelcome). */
function Welcome({ scope, notebookId, notebook, hasSources, loading, failed, onAsk }: { scope: Scope; notebookId: number; notebook?: Notebook; hasSources: boolean; loading: boolean; failed: boolean; onAsk: (q: string) => void }) {
  const st = useStyles();
  const suggestions = useChatSuggestions(scope, notebookId, hasSources && !loading);
  const guided = !hasSources || (!suggestions.loading && suggestions.suggestions.length === 0);
  return (
    <View style={st.welcomeBox} testID="chat-welcome">
      {notebook ? (
        <Text variant="caption" tone="muted">
          {`${notebook.source_count === 1 ? "1 source" : `${notebook.source_count ?? 0} sources`}`}
        </Text>
      ) : null}
      <Text variant="heading" accessibilityRole="header">
        {hasSources ? "Ask your sources" : "Let's start your notebook"}
      </Text>
      <Text tone="muted" testID="chat-welcome-text">
        {failed ? "The chat could not be opened. Check your connection and come back to it." : loading ? "Opening the chat…" : hasSources ? "Ask anything about your sources, or start with one of these questions." : "Add sources to ground the conversation, or pick a starting point and I'll guide you."}
      </Text>
      {loading || failed ? null : guided ? (
        <QuestionChips questions={GUIDED_STARTS} onAsk={onAsk} testID="chat-guided-starts" />
      ) : suggestions.loading ? (
        <Text variant="caption" tone="muted" testID="chat-suggestions-loading">
          Reading your sources for questions…
        </Text>
      ) : (
        <QuestionChips questions={suggestions.suggestions.map((q) => ({ label: q, prompt: q }))} onAsk={onAsk} testID="chat-suggestions" />
      )}
      {!hasSources && !loading ? <Pressable onPress={() => openSheet("add-sources", { notebookId })} accessibilityRole="button" accessibilityLabel="Add sources" style={st.addSources} testID="chat-add-sources"><Icon name="plus" size={16} /><Text variant="label">Add sources</Text></Pressable> : null}
    </View>
  );
}

function Notice({ state, onDismiss }: { state: ChatState; onDismiss: () => void }) {
  const st = useStyles();
  const { colors } = useTheme();
  const n = state.notice!;
  const tone = n.kind === "truncated" || n.kind === "busy" ? "warning" : "danger";
  return (
    <View style={[st.notice, { borderColor: colors.border }]} testID={`chat-notice-${n.kind}`} accessibilityLiveRegion="polite">
      <Icon name={n.kind === "not-sent" ? "offline" : "warning"} size={16} color={tone === "warning" ? colors.warningText : colors.dangerText} />
      <View style={st.noticeText}>
        <Text variant="small" tone={tone} testID="chat-notice-text">
          {n.text}
        </Text>
      </View>
      <IconButton icon="close" label="Dismiss" size={16} onPress={onDismiss} testID="chat-notice-dismiss" />
    </View>
  );
}

/** "Answer finished" or "Stopped", once, when a turn this chat watched ends. */
function useAnnouncements(phase: Phase) {
  const last = useRef<Phase>(phase);
  useEffect(() => {
    const was = last.current;
    last.current = phase;
    if (phase === "settled" && (was === "streaming" || was === "detached")) AccessibilityInfo.announceForAccessibility("Answer finished");
    if (phase === "settled" && was === "cancelling") AccessibilityInfo.announceForAccessibility("Stopped");
  }, [phase]);
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1 },
  welcome: { flexGrow: 1, justifyContent: "flex-end", padding: gutter },
  welcomeBox: { gap: space[3] },
  wide: { width: "100%", maxWidth: CHAT_MAX_WIDTH, alignSelf: "center" },
  notice: { flexDirection: "row", alignItems: "center", gap: space[2], marginHorizontal: space[3], paddingLeft: space[3], borderRadius: radius.md, borderWidth: 1, backgroundColor: c.panel },
  noticeText: { flex: 1, paddingVertical: space[2] },
  addSources: { flexDirection: "row", alignItems: "center", gap: space[1], alignSelf: "flex-start", minHeight: 40, paddingHorizontal: space[3], borderRadius: radius.pill, borderWidth: 1, borderColor: c.border },
}));
