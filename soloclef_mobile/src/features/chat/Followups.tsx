// Three suggested next questions under the latest answer (plan §2.3
// "suggested questions, follow-ups"), from the answer and the notebook's
// sources (POST …/followups), once per answer, a moment after it settles
// (the web's NotebookFollowups). A tap asks it.
import { Pressable, View } from "react-native";

import { Icon } from "../../ui/Icon";
import { Text } from "../../ui/Text";
import { makeStyles, useTheme } from "../../ui/theme/ThemeProvider";
import { radius, space } from "../../ui/theme/tokens";
import { useFollowups, type Scope } from "./chatQueries";

export function Followups({ scope, notebookId, messageId, answer, enabled, onAsk }: { scope: Scope; notebookId: number; messageId: string | null; answer: string; enabled: boolean; onAsk: (question: string) => void }) {
  const st = useStyles();
  const { colors } = useTheme();
  const { suggestions, loading, shown } = useFollowups(scope, notebookId, messageId, answer, enabled);
  if (!shown) return null;
  if (loading) return <Text variant="caption" tone="muted" testID="chat-followups-loading">Thinking of follow-ups…</Text>;
  if (!suggestions.length) return null;
  return (
    <View style={st.list} accessibilityRole="list" accessibilityLabel="Suggested follow-up questions" testID="chat-followups">
      {suggestions.map((q) => (
        <Pressable key={q} onPress={() => onAsk(q)} accessibilityRole="button" accessibilityLabel={`Ask: ${q}`} style={({ pressed }) => [st.chip, pressed && { backgroundColor: colors.muted }]} testID="chat-followup">
          <Icon name="forward" size={14} color={colors.mutedFg} />
          <Text variant="small" numberOfLines={3} style={st.chipText}>
            {q}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

/** The chips of an empty chat: three questions from the sources, or the three guided starts (the web's NotebookWelcome). */
export function QuestionChips({ questions, onAsk, testID }: { questions: { label: string; prompt: string; icon?: "notebooks" | "studio" | "automations" }[]; onAsk: (prompt: string) => void; testID: string }) {
  const st = useStyles();
  const { colors } = useTheme();
  return (
    <View style={st.list} accessibilityRole="list" accessibilityLabel="Suggested questions" testID={testID}>
      {questions.map((q) => (
        <Pressable key={q.label} onPress={() => onAsk(q.prompt)} accessibilityRole="button" accessibilityLabel={`Ask: ${q.label}`} style={({ pressed }) => [st.chip, pressed && { backgroundColor: colors.muted }]} testID={`${testID}-item`}>
          <Icon name={q.icon ?? "chat"} size={14} color={colors.mutedFg} />
          <Text variant="small" style={st.chipText}>
            {q.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  list: { gap: space[2] },
  chip: { flexDirection: "row", alignItems: "flex-start", gap: space[2], minHeight: 44, paddingHorizontal: space[3], paddingVertical: space[2], borderRadius: radius.md, borderWidth: 1, borderColor: c.border, backgroundColor: c.card },
  chipText: { flex: 1, minWidth: 0 },
}));
