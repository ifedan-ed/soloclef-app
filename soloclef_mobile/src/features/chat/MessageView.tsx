// One message of the chat, live or saved alike (one parts model,
// lib/chat/parts.ts). A question: its text with its @ mentions as chips,
// the pictures sent with it, Copy, and Edit on the last one. An answer: its
// timeline (steps with the running clock, reasoning, tool and approval
// cards, the text as native Markdown with citation chips), the server's
// status line, the time it was sent (when timestamps are on), the action
// row, and the follow-ups under the latest. Rows are memoized: drawing one
// never draws the others.
import { Image } from "expo-image";
import { router } from "expo-router";
import { memo } from "react";
import { Pressable, View } from "react-native";

import type { AgentAction } from "../../lib/chat/actions";
import type { PendingLike } from "../../lib/chat/hitl";
import { parseMentionSegments } from "../../lib/chat/mentions";
import { answerText, answerTexts, type ChatMessage } from "../../lib/chat/parts";
import type { CitationToken } from "../../lib/render/citations";
import { Icon } from "../../ui/Icon";
import { ReadingText } from "../../ui/ReadingText";
import { Text } from "../../ui/Text";
import { makeStyles, useTheme } from "../../ui/theme/ThemeProvider";
import { MAX_FONT_SCALE, radius, space, type } from "../../ui/theme/tokens";
import { formatMessageTimestamp, useShowTimestamps } from "../settings/timestamps";
import { openSheet } from "../sheets/catalog";
import type { Scope } from "./chatQueries";
import { Followups } from "./Followups";
import { AnswerActions, QuestionActions } from "./MessageActions";
import { questionPlain } from "./SelectTextSheet";
import { TurnTimeline } from "./timeline/TurnTimeline";
import { hasSummary, useLiveMessage } from "./timeline/SummarySheet";

export type MessageViewProps = {
  message: ChatMessage;
  scope: Scope;
  notebookId: number;
  /** This is the answer of the turn running now. */
  running: boolean;
  startedAt: number | null;
  /** The latest answer: Regenerate and the follow-ups. */
  isLastAnswer: boolean;
  /** The latest question: Edit. */
  isLastQuestion: boolean;
  /** The chat is idle and loaded: Regenerate and Edit may be pressed. */
  idle: boolean;
  pending: readonly PendingLike[];
  actions: readonly AgentAction[];
  /** The text is still arriving (the Markdown reads block by block). */
  streaming: boolean;
  onCitation: (token: CitationToken) => void;
  onRevert: (action: AgentAction) => Promise<void>;
  /** Opens a file the code sandbox wrote; absent while the server serves no sandbox downloads (it does not now). */
  onSandboxDownload?: (path: string) => void;
  onRegenerate: () => void;
  onEdit: (message: ChatMessage) => void;
  onDetails: (message: ChatMessage) => void;
  onDownload: (message: ChatMessage) => void;
  onSaveToNote: (message: ChatMessage) => void;
  onAsk: (question: string) => void;
  savedNote: boolean;
  savingNote: boolean;
  /** The answer's PDF is being made. */
  downloading: boolean;
};

function Timestamp({ iso, testID }: { iso: string; testID: string }) {
  const show = useShowTimestamps();
  if (!show) return null;
  const words = formatMessageTimestamp(iso);
  return words ? (
    <Text variant="caption" tone="muted" testID={testID}>
      {words}
    </Text>
  ) : null;
}

/** A question's text with its @ mentions as chips in the line. */
/**
 * A question as sent, its @mentions as chips (the web's user-message.tsx): a
 * document's chip opens that document's page, as the web's opens its
 * viewer; a folder's, a chat's and a connector account's stay as they are.
 */
function QuestionText({ text, mentions, notebookId }: { text: string; mentions: ChatMessage["mentionInfos"]; notebookId: number }) {
  const st = useStyles();
  const segments = parseMentionSegments(text, mentions ?? []);
  return (
    // The bubble shrinks to the question's words: the text takes their width (fit).
    <ReadingText style={st.questionText} selectable fit maxFontSizeMultiplier={MAX_FONT_SCALE} testID="chat-question-text">
      {segments.map((seg, i) => {
        if (seg.type === "text") return seg.value;
        const { doc } = seg;
        const opens = doc.kind !== "thread" && doc.kind !== "folder" && doc.kind !== "connector";
        const kind = doc.kind === "folder" ? "Folder" : doc.kind === "thread" ? "Chat" : doc.kind === "connector" ? "Connector account" : "Source";
        return (
          <ReadingText
            key={`${seg.start}-${i}`}
            style={st.mentionChip}
            accessibilityRole={opens ? "link" : undefined}
            accessibilityLabel={opens ? `Open ${doc.title}` : `${kind}: ${doc.title}`}
            onPress={opens ? () => router.push({ pathname: "/notebook/[id]/document/[documentId]", params: { id: String(notebookId), documentId: String(doc.id), title: doc.title } }) : undefined}
            testID={opens ? "chat-mention-open" : "chat-mention"}
          >
            {`@${doc.title}`}
          </ReadingText>
        );
      })}
    </ReadingText>
  );
}

export const MessageView = memo(function MessageView(props: MessageViewProps) {
  const st = useStyles();
  const { colors } = useTheme();
  const { message, running, startedAt, isLastAnswer, isLastQuestion, idle, pending, actions, streaming } = props;
  // The answer as it is now, for its Summary sheet (live while the sheet is open).
  const live = useLiveMessage(message, running);
  if (message.role === "user") {
    const text = answerText(message.parts);
    const images = message.parts.flatMap((p) => (p.type === "image" ? [p.image] : []));
    return (
      <View style={st.userRow} testID="chat-question">
        <View style={st.userBubble}>
          {images.length ? (
            <View style={st.thumbs}>
              {images.map((uri, i) => (
                <Pressable key={i} onPress={() => openSheet("image", { uri, alt: `Picture ${i + 1} sent with the question` })} accessibilityRole="imagebutton" accessibilityLabel={`Picture ${i + 1} sent with the question. Opens full screen`} testID="chat-question-image">
                  <Image source={{ uri }} style={st.thumb} contentFit="cover" />
                </Pressable>
              ))}
            </View>
          ) : null}
          {text ? <QuestionText text={text} mentions={message.mentionInfos} notebookId={props.notebookId} /> : null}
        </View>
        <View style={st.userMeta}>
          <Timestamp iso={message.createdAt} testID="chat-question-time" />
          <QuestionActions text={text} shown={questionPlain(text, message.mentionInfos)} canEdit={isLastQuestion && idle && !!message.dbId} onEdit={() => props.onEdit(message)} />
        </View>
      </View>
    );
  }
  const text = answerText(message.parts);
  const texts = answerTexts(message.parts);
  return (
    <View style={st.answer} testID="chat-answer" accessibilityLabel={running ? "Answer being written" : undefined}>
      <TurnTimeline message={message} running={running} startedAt={startedAt} pending={pending} actions={actions} onRevert={props.onRevert} onSandboxDownload={props.onSandboxDownload} onCitation={props.onCitation} streaming={streaming} live={live} />
      {/* An answer waiting on an approval or questions has nothing to copy, save or ask again yet: its row comes once it goes on. */}
      {!running && pending.length === 0 ? (
        <>
          <Timestamp iso={message.createdAt} testID="chat-answer-time" />
          <AnswerActions text={text} texts={texts} isLast={isLastAnswer} canRegenerate={idle} canDownload={!!message.dbId} downloading={props.downloading} onDownload={() => props.onDownload(message)} onSaveToNote={() => props.onSaveToNote(message)} onRegenerate={props.onRegenerate} onDetails={() => props.onDetails(message)} onSummary={hasSummary(message) ? () => openSheet("turn-summary", { source: live }) : undefined} saved={props.savedNote} saving={props.savingNote} />
          {isLastAnswer && idle ? <Followups scope={props.scope} notebookId={props.notebookId} messageId={message.dbId ? message.id : null} answer={text} enabled={isLastAnswer && idle} onAsk={props.onAsk} /> : null}
        </>
      ) : null}
      {running && message.parts.length === 0 ? <Icon name="clock" size={14} color={colors.mutedFg} /> : null}
    </View>
  );
});

const useStyles = makeStyles((c) => ({
  userRow: { alignItems: "flex-end", paddingHorizontal: space[4], paddingTop: space[4], gap: 2 },
  userBubble: { maxWidth: "85%", backgroundColor: c.muted, borderRadius: radius.lg + 4, paddingHorizontal: space[4], paddingVertical: space[2] + 2, gap: space[2] },
  userMeta: { alignItems: "flex-end", gap: 0 },
  questionText: { ...type.body, color: c.fg },
  mentionChip: { backgroundColor: c.card, color: c.brandText, fontWeight: "600", borderRadius: 6 },
  thumbs: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  thumb: { width: 96, height: 96, borderRadius: radius.md, backgroundColor: c.border },
  answer: { paddingHorizontal: space[4], paddingVertical: space[3], gap: space[2] },
}));
