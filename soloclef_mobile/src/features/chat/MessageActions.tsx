// The quiet row under a finished answer, the web's AssistantActionBar: Copy
// (the answer as plain text, citations as [n] and its sources at the end, as
// the website copies it: features/chat/answerCopy.ts; a tick, "Answer
// copied" said once), Select text (the same text in one native text view,
// for choosing part of it: SelectTextSheet.tsx), Download as PDF (the server typesets
// the saved answer, handed to the share sheet), Save to note, Regenerate
// (the latest answer only), and More (the Details sheet: when it was sent,
// its token usage and cost, Revert turn). Under a question: Copy, Select
// text, and Edit on the last one (the web's UserActionBar).
import { useQueryClient } from "@tanstack/react-query";
import * as Clipboard from "expo-clipboard";
import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Pressable, View } from "react-native";

import { IconButton } from "../../ui/IconButton";
import { Text } from "../../ui/Text";
import { makeStyles } from "../../ui/theme/ThemeProvider";
import { space } from "../../ui/theme/tokens";
import { useToast } from "../../ui/Toast";
import { openSheet } from "../sheets/catalog";
import { useAccountScope } from "../settings/account";
import { answerPlain } from "./answerCopy";

/** Copy shows its tick this long: 1.5 s (the web's). docs/limits.md, "Interface". */
export const COPY_TICK_MS = 1500;

/** Copy with its tick; `text` is the words, or how to make them at the press (an answer names its sources first). */
export function useCopy(text: string | (() => Promise<string>), said: string): { copied: boolean; copy: () => void } {
  const toast = useToast();
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  const copy = () => {
    (typeof text === "string" ? Promise.resolve(text) : text()).then((words) => Clipboard.setStringAsync(words)).then(
      () => {
        setCopied(true);
        AccessibilityInfo.announceForAccessibility(said);
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => setCopied(false), COPY_TICK_MS);
      },
      () => toast("Couldn't copy.", { error: true }),
    );
  };
  return { copied, copy };
}

export function AnswerActions({ text, texts, isLast, canRegenerate, canDownload, downloading, onDownload, onSaveToNote, onRegenerate, onDetails, onSummary, saved, saving }: {
  text: string;
  /** The answer's text parts, in order: what Copy and Select text flatten. */
  texts: readonly string[];
  isLast: boolean;
  canRegenerate: boolean;
  /** The answer is saved (it has its row), which the PDF is made from. */
  canDownload: boolean;
  /** Its PDF is being made. */
  downloading: boolean;
  onDownload: () => void;
  onSaveToNote: () => void;
  onRegenerate: () => void;
  onDetails: () => void;
  /** Opens the answer's Summary (its steps); undefined when it took none. */
  onSummary?: () => void;
  saved: boolean;
  saving: boolean;
}) {
  const st = useStyles();
  const client = useQueryClient();
  const { accountId } = useAccountScope();
  const { copied, copy } = useCopy(() => answerPlain(client, accountId, texts), "Answer copied");
  const has = text.trim().length > 0;
  return (
    <View style={st.row} testID="chat-answer-actions">
      <IconButton icon={copied ? "check" : "copy"} label={copied ? "Answer copied" : "Copy answer"} disabled={!has} size={18} onPress={copy} testID="answer-copy" />
      <IconButton icon="selectText" label="Select text" disabled={!has} size={18} onPress={() => openSheet("select-text", { answer: texts })} testID="answer-select-text" />
      <IconButton icon="download" label="Download as PDF" disabled={!has || !canDownload} busy={downloading} size={18} onPress={onDownload} testID="answer-download" />
      <IconButton icon={saved ? "check" : "notes"} label={saved ? "Saved to a note" : "Save to note"} disabled={!has || saving} size={18} onPress={onSaveToNote} testID="answer-save-note" />
      {isLast ? <IconButton icon="refresh" label="Regenerate response" disabled={!canRegenerate} size={18} onPress={onRegenerate} testID="answer-regenerate" /> : null}
      <IconButton icon="ellipsis" label="More: when it was sent, token usage, Revert turn" size={18} onPress={onDetails} testID="answer-more" />
      {onSummary ? (
        <Pressable onPress={onSummary} accessibilityRole="button" accessibilityLabel="Summary: the steps this answer took" hitSlop={8} style={st.summary} testID="answer-summary">
          <Text variant="small" tone="muted">
            Summary
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** `text`: the question as sent; `shown`: as its bubble reads it (mentions as "@title"), what Select text shows. */
export function QuestionActions({ text, shown, canEdit, onEdit }: { text: string; shown: string; canEdit: boolean; onEdit: () => void }) {
  const st = useStyles();
  const { copied, copy } = useCopy(text, "Question copied");
  return (
    <View style={[st.row, st.right]} testID="chat-question-actions">
      <IconButton icon={copied ? "check" : "copy"} label={copied ? "Question copied" : "Copy question"} size={16} onPress={copy} testID="question-copy" />
      <IconButton icon="selectText" label="Select text" size={16} onPress={() => openSheet("select-text", { question: shown })} testID="question-select-text" />
      {canEdit ? <IconButton icon="edit" label="Edit the question" size={16} onPress={onEdit} testID="question-edit" /> : null}
    </View>
  );
}

const useStyles = makeStyles(() => ({
  row: { flexDirection: "row", alignItems: "center", marginLeft: -space[2] },
  right: { justifyContent: "flex-end", marginLeft: 0, marginRight: -space[2] },
  summary: { minHeight: 44, justifyContent: "center", paddingHorizontal: space[2] },
}));
