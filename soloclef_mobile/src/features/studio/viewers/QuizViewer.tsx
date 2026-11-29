// The quiz (plan §2.5), the web's quiz-viewer.tsx natively: one question at
// a time with four options; an answer shows the verdict and each option's
// rationale (older quizzes' one explanation under the correct option);
// Explain, Previous, Skip or Next, Finish; then the score with its
// breakdown (correct, missed, skipped, each listed and reviewable) and
// Retake (missed questions, or all); and a review of any question. Answers
// go to the server through the outbox (studyMutations.ts); the server's
// state opens the quiz at the first unanswered question, or at the score.
import { useEffect, useState } from "react";
import { AccessibilityInfo, Pressable, ScrollView, View } from "react-native";

import { quizExplainMessage } from "../../../lib/studio/explain";
import { WORDS } from "../../../lib/studio/labels";
import { type ArtifactManifest, primaryFile, STUDY_MAX_VIEWER_BYTES } from "../../../lib/studio/manifest";
import { firstUnansweredPosition, normalizeQuizState, optionFeedback, type Quiz, type QuizRetakeMode, quizResults, quizRunComplete, quizSchema, type QuizState } from "../../../lib/studio/quiz";
import { Button } from "../../../ui/Button";
import { feel } from "../../../ui/haptics";
import { Icon } from "../../../ui/Icon";
import { Segmented } from "../../../ui/Segmented";
import { Text } from "../../../ui/Text";
import { makeStyles, useTheme } from "../../../ui/theme/ThemeProvider";
import { gutter, radius, space, TOUCH } from "../../../ui/theme/tokens";
import { useDelayedFlag } from "../../../ui/useDelayedFlag";
import type { StudioScope } from "../queries";
import { useQuizProgress } from "../studyMutations";
import { useArtifactContent } from "../useArtifactContent";
import { StudyText } from "./StudyText";

const OPTION_LABELS = ["A", "B", "C", "D"] as const;
type Screen = "taking" | "score" | "review";

export function QuizViewer({ scope, manifest, onExplain }: { scope: StudioScope; manifest: ArtifactManifest; onExplain?: (message: string) => void }) {
  const st = useStyles();
  const primary = primaryFile(manifest);
  const loaded = useArtifactContent<Quiz>(manifest.artifact_id, manifest.generation, primary, STUDY_MAX_VIEWER_BYTES, (text) => quizSchema.parse(JSON.parse(text)));
  const waiting = useDelayedFlag(loaded.status === "loading");
  if (loaded.status === "loading") {
    return waiting ? (
      <Text tone="muted" style={st.pad} accessibilityLiveRegion="polite" testID="quiz-loading">
        Loading quiz…
      </Text>
    ) : null;
  }
  if (loaded.status === "error") {
    // A read that failed or got no answer (lib/api/client.ts, READ_ANSWER_MS) is tried again from here.
    return (
      <View style={[st.pad, { gap: space[3], alignItems: "flex-start" }]}>
        <Text tone="danger" testID="quiz-error">
          {"This quiz can't be displayed."}
        </Text>
        <Button small kind="secondary" icon="retry" label={WORDS.try_again} onPress={loaded.retry} testID="quiz-retry" />
      </View>
    );
  }
  return <Taking scope={scope} manifest={manifest} quiz={loaded.value} onExplain={onExplain} />;
}

function Taking({ scope, manifest, quiz, onExplain }: { scope: StudioScope; manifest: ArtifactManifest; quiz: Quiz; onExplain?: (message: string) => void }) {
  const st = useStyles();
  const { colors } = useTheme();
  const progress = useQuizProgress({ scope, artifactId: manifest.artifact_id, generation: manifest.generation });
  const fromServer = normalizeQuizState(manifest.quiz_state, manifest.generation, quiz.questions.length);
  const [state, setState] = useState<QuizState>(fromServer);
  const [seen, setSeen] = useState(manifest.quiz_state);
  if (seen !== manifest.quiz_state) {
    setSeen(manifest.quiz_state);
    setState(fromServer);
  }
  const [screen, setScreen] = useState<Screen>(() => (quizRunComplete(fromServer) ? "score" : "taking"));
  const [position, setPosition] = useState(() => firstUnansweredPosition(fromServer));
  const [reviewIndex, setReviewIndex] = useState(0);
  const [announcement, setAnnouncement] = useState("");
  useEffect(() => {
    if (announcement) AccessibilityInfo.announceForAccessibility(announcement);
  }, [announcement]);

  const results = quizResults(quiz, state);
  const questionIndex = state.active_question_indices[position] ?? 0;
  const question = quiz.questions[questionIndex];
  const submitted = state.answers[String(questionIndex)];
  const answered = submitted !== undefined;
  const last = position === state.active_question_indices.length - 1;

  const apply = (next: QuizState) => setState(next);
  const choose = (option: number) => {
    if (answered) return;
    feel(option === question.correct_option_index ? "approve" : "choice");
    apply(progress.answer(state, questionIndex, option));
    setAnnouncement(option === question.correct_option_index ? WORDS.quiz_right : `${WORDS.quiz_not_quite}. ${WORDS.quiz_correct_answer}: ${question.options[question.correct_option_index]}`);
  };
  const forward = () => {
    feel("choice");
    if (last) setScreen("score");
    else {
      setPosition((p) => p + 1);
      setAnnouncement(`Question ${position + 2} of ${state.active_question_indices.length}`);
    }
  };
  const skip = () => {
    if (answered) return;
    apply(progress.skip(state, questionIndex));
    forward();
  };
  const retake = (mode: QuizRetakeMode) => {
    feel("choice");
    apply(progress.retake(quiz, state, mode));
    setPosition(0);
    setScreen("taking");
  };

  if (screen === "score") {
    return <Score quiz={quiz} results={results} onReview={(i) => { setReviewIndex(i); setScreen("review"); }} onRetake={retake} />;
  }
  if (screen === "review") {
    return <Review quiz={quiz} state={state} index={reviewIndex} onIndex={setReviewIndex} onExit={() => setScreen("score")} />;
  }

  return (
    <ScrollView contentContainerStyle={st.body} testID="viewer-quiz">
      <View style={st.topRow}>
        <Text variant="small" tone="muted" numberOfLines={1} style={{ flex: 1 }}>
          {quiz.title}
        </Text>
        <Text variant="small" tone="muted" testID="quiz-position">
          {position + 1} / {state.active_question_indices.length}
        </Text>
      </View>
      <View style={[st.track, { backgroundColor: colors.border }]} accessibilityRole="progressbar" accessibilityLabel="Quiz progress" accessibilityValue={{ min: 0, max: 100, now: Math.round(((position + (answered ? 1 : 0)) / state.active_question_indices.length) * 100) }}>
        <View style={[st.fill, { width: `${((position + (answered ? 1 : 0)) / state.active_question_indices.length) * 100}%`, backgroundColor: colors.brand }]} />
      </View>
      <View accessibilityRole="header">
        <StudyText content={question.question_text} variant="heading" testID="quiz-question" />
      </View>
      <View style={{ gap: space[2] }} accessibilityRole="radiogroup" accessibilityLabel={`Question ${questionIndex + 1} options`}>
        {question.options.map((option, index) => {
          const correct = index === question.correct_option_index;
          const chosen = index === submitted;
          const feedback = answered ? optionFeedback(question, index, submitted) : null;
          const border = answered && correct ? colors.successText : answered && chosen ? colors.dangerText : colors.border;
          return (
            <View key={index} style={[st.option, { borderColor: border }]} testID={`quiz-option-${index}`}>
              <Pressable accessibilityRole="radio" accessibilityLabel={`${OPTION_LABELS[index]}. ${option}`} accessibilityState={{ checked: chosen, disabled: answered }} aria-checked={chosen} aria-disabled={answered} disabled={answered} onPress={() => choose(index)} style={st.optionPress} testID={`quiz-choose-${index}`}>
                <Text variant="label" tone="muted">
                  {OPTION_LABELS[index]}.
                </Text>
                <View style={{ flex: 1 }}>
                  <StudyText content={option} />
                </View>
                {answered && correct ? <Icon name="circleCheck" size={20} color={colors.successText} /> : answered && chosen ? <Icon name="circleX" size={20} color={colors.dangerText} /> : null}
              </Pressable>
              {feedback && (feedback.verdict || feedback.text) ? (
                <View style={st.rationale} testID={`quiz-rationale-${index}`}>
                  {feedback.verdict ? (
                    <Text variant="label" tone={feedback.verdict === "not_quite" ? "danger" : "success"}>
                      {feedback.verdict === "right" ? WORDS.quiz_right : feedback.verdict === "correct" ? WORDS.quiz_correct_answer : WORDS.quiz_not_quite}
                    </Text>
                  ) : null}
                  {feedback.text ? <StudyText content={feedback.text} variant="small" /> : null}
                </View>
              ) : null}
            </View>
          );
        })}
      </View>
      <View style={st.actions}>
        {answered && onExplain ? <Button small kind="outline" icon="studio" label={WORDS.explain} accessibilityHint={WORDS.explain_quiz_label} onPress={() => onExplain(quizExplainMessage({ question: question.question_text, options: question.options, correct: question.correct_option_index, chosen: submitted }))} testID="quiz-explain" /> : <View />}
        <View style={{ flexDirection: "row", gap: space[2] }}>
          <Button small kind="ghost" icon="arrowLeft" label={WORDS.quiz_previous} disabled={position === 0} onPress={() => { feel("choice"); setPosition((p) => p - 1); }} testID="quiz-previous" />
          <Button small kind="primary" label={answered ? (last ? WORDS.quiz_finish : WORDS.quiz_next) : WORDS.quiz_skip} onPress={answered ? forward : skip} testID="quiz-forward" />
        </View>
      </View>
    </ScrollView>
  );
}

function Score({ quiz, results, onReview, onRetake }: { quiz: Quiz; results: ReturnType<typeof quizResults>; onReview: (i: number) => void; onRetake: (mode: QuizRetakeMode) => void }) {
  const st = useStyles();
  const { colors } = useTheme();
  const [category, setCategory] = useState<"correct" | "missed" | "skipped">("missed");
  const unresolved = new Set([...results.missed, ...results.skipped]);
  const correctIndices = quiz.questions.map((_, i) => i).filter((i) => !unresolved.has(i));
  const lists = { correct: correctIndices, missed: results.missed, skipped: results.skipped };
  const n = quiz.questions.length;
  return (
    <ScrollView contentContainerStyle={st.body} testID="viewer-quiz-score">
      <Text variant="small" tone="muted">
        Your score
      </Text>
      <Text variant="title" accessibilityRole="header" accessibilityLiveRegion="polite" testID="quiz-score">
        {results.correct}/{n} <Text variant="title" tone="muted">({results.percentage}%)</Text>
      </Text>
      <View style={st.breakdown} accessibilityLabel={`${results.correct} correct, ${results.missed.length} missed, ${results.skipped.length} skipped`}>
        <View style={{ flex: results.correct, backgroundColor: colors.brand }} />
        <View style={{ flex: results.missed.length, backgroundColor: colors.brand, opacity: 0.3 }} />
        <View style={{ flex: results.skipped.length, backgroundColor: colors.muted }} />
      </View>
      <Segmented value={category} onChange={setCategory} label="Score breakdown" testID="quiz-breakdown" options={[{ value: "correct", label: `${results.correct} correct`, testID: "quiz-tab-correct" }, { value: "missed", label: `${results.missed.length} missed`, testID: "quiz-tab-missed" }, { value: "skipped", label: `${results.skipped.length} skipped`, testID: "quiz-tab-skipped" }]} />
      <View style={{ gap: space[1] }}>
        {lists[category].length === 0 ? (
          <Text tone="muted">None</Text>
        ) : (
          lists[category].map((i) => (
            <Pressable key={i} accessibilityRole="button" accessibilityLabel={`Review question ${i + 1}`} onPress={() => onReview(i)} style={st.reviewRow} testID={`quiz-review-${i}`}>
              <Text variant="label">{i + 1}.</Text>
              <View style={{ flex: 1 }}>
                <StudyText content={quiz.questions[i].question_text} variant="small" />
              </View>
              <Icon name="forward" size={16} color={colors.mutedFg} />
            </Pressable>
          ))
        )}
      </View>
      <View style={st.actions}>
        <Button small kind="outline" label="Review" onPress={() => onReview(0)} testID="quiz-review" />
        <View style={{ flexDirection: "row", gap: space[2] }}>
          <Button small kind="secondary" icon="retry" label="Retake missed" disabled={results.missed.length + results.skipped.length === 0} onPress={() => onRetake("missed")} testID="quiz-retake-missed" />
          <Button small kind="primary" icon="retry" label="Retake all" onPress={() => onRetake("all")} testID="quiz-retake-all" />
        </View>
      </View>
    </ScrollView>
  );
}

function Review({ quiz, state, index, onIndex, onExit }: { quiz: Quiz; state: QuizState; index: number; onIndex: (i: number) => void; onExit: () => void }) {
  const st = useStyles();
  const { colors } = useTheme();
  const question = quiz.questions[index];
  const selected = state.answers[String(index)];
  return (
    <ScrollView contentContainerStyle={st.body} testID="viewer-quiz-review">
      <View style={st.topRow}>
        <View style={{ flex: 1 }}>
          <Text variant="small" tone="muted">
            Review
          </Text>
          <Text variant="label" accessibilityRole="header" accessibilityLiveRegion="polite">
            Question {index + 1} of {quiz.questions.length}
          </Text>
        </View>
        <Button small kind="outline" label="Exit review" onPress={onExit} testID="quiz-exit-review" />
      </View>
      <StudyText content={question.question_text} variant="heading" />
      <View style={{ gap: space[2] }}>
        {question.options.map((option, i) => {
          const correct = i === question.correct_option_index;
          const chosen = i === selected;
          return (
            <View key={i} style={[st.option, st.optionPress, { borderColor: correct ? colors.successText : chosen ? colors.dangerText : colors.border }]} accessible accessibilityLabel={`${OPTION_LABELS[i]}. ${option}. ${correct ? WORDS.quiz_correct_answer : chosen ? WORDS.quiz_incorrect_answer : ""}`}>
              <Text variant="label" tone="muted">
                {OPTION_LABELS[i]}.
              </Text>
              <View style={{ flex: 1 }}>
                <StudyText content={option} />
                {question.option_rationales?.[i] ? <StudyText content={question.option_rationales[i]} variant="small" style={{ marginTop: 4, color: colors.mutedFg }} /> : null}
              </View>
              {correct ? <Icon name="circleCheck" size={20} color={colors.successText} /> : chosen ? <Icon name="circleX" size={20} color={colors.dangerText} /> : null}
            </View>
          );
        })}
      </View>
      <View style={[st.explanation, { borderColor: colors.border }]}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: space[2] }}>
          <Icon name="lightbulb" size={16} />
          <Text variant="label">{WORDS.quiz_explanation}</Text>
        </View>
        <StudyText content={question.explanation_text} variant="small" />
      </View>
      <View style={st.actions}>
        <Button small kind="ghost" icon="arrowLeft" label={WORDS.quiz_previous} disabled={index === 0} onPress={() => onIndex(index - 1)} testID="quiz-review-previous" />
        <Button small kind="ghost" icon="arrowRight" label={WORDS.quiz_next} disabled={index === quiz.questions.length - 1} onPress={() => onIndex(index + 1)} testID="quiz-review-next" />
      </View>
    </ScrollView>
  );
}

const useStyles = makeStyles((c) => ({
  pad: { padding: gutter },
  body: { padding: gutter, gap: space[4], paddingBottom: space[8] },
  topRow: { flexDirection: "row", gap: space[3], alignItems: "center", justifyContent: "space-between" },
  track: { height: 6, borderRadius: 3, overflow: "hidden" },
  fill: { height: 6 },
  option: { borderWidth: 1, borderRadius: radius.md },
  optionPress: { flexDirection: "row", alignItems: "center", gap: space[3], padding: space[3], minHeight: TOUCH + 8 },
  rationale: { paddingHorizontal: space[3], paddingBottom: space[3], paddingLeft: space[8], gap: 2 },
  actions: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space[2], flexWrap: "wrap" },
  breakdown: { flexDirection: "row", height: 16, borderRadius: 8, overflow: "hidden", backgroundColor: c.muted },
  reviewRow: { flexDirection: "row", alignItems: "center", gap: space[2], paddingVertical: space[2], paddingHorizontal: space[2], minHeight: TOUCH, borderRadius: radius.sm },
  explanation: { borderWidth: 1, borderRadius: radius.md, padding: space[3], gap: space[2] },
}));
