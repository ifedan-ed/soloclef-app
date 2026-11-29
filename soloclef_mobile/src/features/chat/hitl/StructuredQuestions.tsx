// Questions the agent asks before going on (plan §2.3 "structured
// questions"), docked above the question box as on the web
// (StructuredQuestionPrompt): one question at a time, a letter per option,
// one or many picked, or a text; Skip (cancel), Back, Next, Continue. The
// answers go as one decision (lib/chat/hitl.ts questionResponse). The box
// itself is off while a question waits. An infographic style's option shows
// its preview, as on the web; a long list scrolls within OPTIONS_MAX_HEIGHT.
import { Image } from "expo-image";
import { useState } from "react";
import { Pressable, ScrollView, TextInput, View } from "react-native";

import { websiteUrl } from "../../../lib/api/server";
import { initialAnswers, PREVIEW_ASSETS, questionProblem, questionResponse, type PendingLike, type StructuredQuestionData } from "../../../lib/chat/hitl";
import { Button } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { Text } from "../../../ui/Text";
import { makeStyles, useTheme } from "../../../ui/theme/ThemeProvider";
import { radius, space, type } from "../../../ui/theme/tokens";
import { useHitl } from "./HitlContext";

/** The options scroll within this height: 192 pt (the web's max-h-48). docs/limits.md, "Chat". */
const OPTIONS_MAX_HEIGHT = 192;

export function StructuredQuestions({ pending, data }: { pending: PendingLike; data: StructuredQuestionData }) {
  const st = useStyles();
  const { colors } = useTheme();
  const hitl = useHitl();
  const [answers, setAnswers] = useState<Record<string, string[] | string>>(() => initialAnswers(data));
  const [index, setIndex] = useState(0);
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const question = data.questions[index];
  const last = index === data.questions.length - 1;
  const submit = (cancelled: boolean) => {
    if (!hitl || submitted) return;
    if (!cancelled) {
      const problem = questionProblem(question, answers[question.id]);
      if (problem) {
        setError(problem);
        return;
      }
    }
    setError("");
    setSubmitted(true);
    hitl.respond(pending.interruptId, questionResponse(pending, data, answers, cancelled));
  };
  const pick = (optionId: string) =>
    setAnswers((current) => {
      const chosen = Array.isArray(current[question.id]) ? (current[question.id] as string[]) : [];
      const next = question.input_type === "single_select" ? [optionId] : chosen.includes(optionId) ? chosen.filter((id) => id !== optionId) : [...chosen, optionId];
      return { ...current, [question.id]: next };
    });
  const chosen = Array.isArray(answers[question.id]) ? (answers[question.id] as string[]) : [];
  return (
    <View style={st.card} testID="chat-questions" accessibilityLabel={`${data.title}, question ${index + 1} of ${data.questions.length}`}>
      <View style={st.head}>
        <Text variant="label" accessibilityRole="header">
          {data.title || "Questions"}
        </Text>
        <Text variant="caption" tone="muted">{`${index + 1} of ${data.questions.length}`}</Text>
      </View>
      {data.message ? (
        <Text variant="caption" tone="muted">
          {data.message}
        </Text>
      ) : null}
      <Text variant="label" testID="chat-questions-prompt">{`${index + 1}. ${question.prompt}`}</Text>
      {question.input_type === "free_text" ? (
        <TextInput
          value={String(answers[question.id] ?? "")}
          onChangeText={(v) => setAnswers((c) => ({ ...c, [question.id]: v }))}
          multiline
          maxLength={4000}
          editable={!submitted}
          style={[st.input, { color: colors.fg, borderColor: colors.border }]}
          accessibilityLabel={question.prompt}
          testID="chat-questions-text"
        />
      ) : (
        <ScrollView style={{ maxHeight: OPTIONS_MAX_HEIGHT }} contentContainerStyle={st.options} nestedScrollEnabled keyboardShouldPersistTaps="handled" accessibilityRole={question.input_type === "single_select" ? "radiogroup" : undefined} testID="chat-questions-options">
          {question.options.map((option, i) => {
            const on = chosen.includes(option.id);
            return (
              <Pressable
                key={option.id}
                onPress={() => !submitted && pick(option.id)}
                accessibilityRole={question.input_type === "single_select" ? "radio" : "checkbox"}
                aria-checked={on} aria-disabled={submitted}
                accessibilityLabel={[option.label, option.description].filter(Boolean).join(", ")}
                style={[st.option, { borderColor: on ? colors.brand : colors.border, backgroundColor: on ? colors.muted : colors.card }]}
                testID={`chat-questions-option-${option.id}`}
              >
                <View style={[st.letter, { backgroundColor: on ? colors.brand : colors.muted }]}>
                  <Text variant="caption" style={{ color: on ? colors.brandFg : colors.mutedFg }}>
                    {String.fromCharCode(65 + i)}
                  </Text>
                </View>
                {option.preview_asset ? <Image source={{ uri: websiteUrl(PREVIEW_ASSETS[option.preview_asset]) }} style={st.preview} contentFit="cover" accessible={false} /> : null}
                <View style={st.optionText}>
                  <Text variant="small">{option.label}</Text>
                  {option.description ? (
                    <Text variant="caption" tone="muted" numberOfLines={1}>
                      {option.description}
                    </Text>
                  ) : null}
                </View>
                {on ? <Icon name="check" size={16} color={colors.brandText} /> : null}
              </Pressable>
            );
          })}
        </ScrollView>
      )}
      <View style={st.foot}>
        <Text variant="caption" tone="danger" style={st.grow} accessibilityLiveRegion="polite" testID="chat-questions-error">
          {error}
        </Text>
        <Button small kind="ghost" label="Skip" disabled={submitted} onPress={() => submit(true)} testID="chat-questions-skip" />
        {index > 0 ? <Button small kind="outline" label="Back" disabled={submitted} onPress={() => { setError(""); setIndex((i) => i - 1); }} testID="chat-questions-back" /> : null}
        <Button
          small
          label={submitted ? "Continuing…" : last ? "Continue" : "Next"}
          busy={submitted}
          onPress={() => {
            if (last) {
              submit(false);
              return;
            }
            const problem = questionProblem(question, answers[question.id]);
            if (problem) setError(problem);
            else {
              setError("");
              setIndex((i) => i + 1);
            }
          }}
          testID="chat-questions-next"
        />
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  card: { marginHorizontal: space[3], marginBottom: space[2], padding: space[3], gap: space[2], borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, backgroundColor: c.panel },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  options: { gap: space[1] },
  option: { flexDirection: "row", alignItems: "center", gap: space[2], minHeight: 44, borderWidth: 1, borderRadius: radius.sm, paddingHorizontal: space[2], paddingVertical: space[1] },
  letter: { width: 24, height: 24, borderRadius: 6, alignItems: "center", justifyContent: "center" },
  optionText: { flex: 1, minWidth: 0 },
  preview: { width: 58, height: 32, borderRadius: 4, backgroundColor: c.muted },
  input: { ...type.body, borderWidth: 1, borderRadius: radius.sm, paddingHorizontal: space[3], paddingVertical: space[2], minHeight: 60, backgroundColor: c.card },
  foot: { flexDirection: "row", alignItems: "center", gap: space[2], flexWrap: "wrap" },
  grow: { flex: 1, minWidth: 80 },
}));
