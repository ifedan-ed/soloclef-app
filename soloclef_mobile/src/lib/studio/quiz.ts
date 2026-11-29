// A quiz as the backend saves it, and the state the server keeps for it (the
// answers, the skipped questions, a retake's scope): a port of the web's
// formats/quiz/{schema,state,rationale}.ts. tests/web/study.test.ts
// runs both.
import { z } from "zod";

import { parseStudyText } from "./studyText";

/** A quiz has 5 to 30 questions (the server's). docs/limits.md, "Studio". */
export const QUIZ_MIN_QUESTIONS = 5;
export const QUIZ_MAX_QUESTIONS = 30;

function codePointLength(value: string): number {
  return [...value].length;
}

function hasUnsupportedControlCharacter(value: string): boolean {
  for (const character of value) {
    const codePoint = character.codePointAt(0) ?? 0;
    if (codePoint === 0x7f || (codePoint >= 0 && codePoint <= 0x08) || codePoint === 0x0b || codePoint === 0x0c || (codePoint >= 0x0e && codePoint <= 0x1f)) return true;
  }
  return false;
}

function boundedStudyText(name: string, maximum: number) {
  return z
    .string()
    .refine((value) => value.trim().length > 0, `${name} must not be empty`)
    .refine((value) => codePointLength(value) <= maximum, `${name} is too long`)
    .refine((value) => !hasUnsupportedControlCharacter(value), `${name} has control characters`)
    .refine((value) => parseStudyText(value) !== null, `${name} has invalid LaTeX delimiters`);
}

function normalizedText(value: string): string {
  let normalized = "";
  let pendingSpace = false;
  for (const character of value.normalize("NFKC").toLocaleLowerCase().trim()) {
    if (character.trim() === "") {
      pendingSpace = normalized.length > 0;
    } else {
      if (pendingSpace) normalized += " ";
      normalized += character;
      pendingSpace = false;
    }
  }
  return normalized;
}

export const quizQuestionSchema = z
  .object({
    question_text: boundedStudyText("Question", 4_000),
    options: z
      .array(boundedStudyText("Option", 4_000))
      .length(4)
      .refine((options) => new Set(options.map(normalizedText)).size === options.length, "Options must be distinct"),
    correct_option_index: z.number().int().min(0).max(3),
    explanation_text: boundedStudyText("Explanation", 12_000),
    /** Newer quizzes: why each option is right or wrong, in option order. */
    option_rationales: z.array(boundedStudyText("Rationale", 2_000)).length(4).optional(),
  })
  .strict();

export const quizSchema = z
  .object({
    schema_version: z.literal(1),
    title: z
      .string()
      .refine((value) => value.trim().length > 0, "Title must not be empty")
      .refine((value) => codePointLength(value) <= 200, "Title is too long")
      .refine((value) => !value.includes("\n") && !value.includes("\r") && !hasUnsupportedControlCharacter(value), "Title contains unsupported content"),
    questions: z.array(quizQuestionSchema).min(QUIZ_MIN_QUESTIONS).max(QUIZ_MAX_QUESTIONS),
  })
  .strict()
  .superRefine((quiz, context) => {
    const seen = new Set<string>();
    quiz.questions.forEach((question, index) => {
      const normalized = normalizedText(question.question_text);
      if (seen.has(normalized)) context.addIssue({ code: "custom", path: ["questions", index, "question_text"], message: "Duplicate question" });
      seen.add(normalized);
    });
  });

export type Quiz = z.infer<typeof quizSchema>;
export type QuizQuestion = Quiz["questions"][number];

export const quizStateSchema = z
  .object({
    generation: z.number().int().positive(),
    mode: z.enum(["all", "missed"]),
    active_question_indices: z.array(z.number().int().nonnegative()).max(QUIZ_MAX_QUESTIONS),
    answers: z.record(z.string(), z.number().int().min(0).max(3)),
    skipped_question_indices: z.array(z.number().int().nonnegative()).max(QUIZ_MAX_QUESTIONS),
  })
  .strict();

export type QuizState = z.infer<typeof quizStateSchema>;
export type QuizRetakeMode = QuizState["mode"];

export function emptyQuizState(generation: number, questionCount: number): QuizState {
  return { generation, mode: "all", active_question_indices: Array.from({ length: questionCount }, (_, index) => index), answers: {}, skipped_question_indices: [] };
}

export function normalizeQuizState(value: unknown, generation: number, questionCount: number): QuizState {
  const parsed = quizStateSchema.safeParse(value);
  if (!parsed.success || parsed.data.generation !== generation) return emptyQuizState(generation, questionCount);
  const scope = parsed.data.active_question_indices;
  const validScope = scope.length > 0 && scope.every((index, position) => index < questionCount && (position === 0 || scope[position - 1] < index));
  const canonical = parsed.data.mode !== "all" || (scope.length === questionCount && scope.every((index, position) => index === position));
  if (!validScope || !canonical) return emptyQuizState(generation, questionCount);
  const answers: Record<string, number> = {};
  for (let index = 0; index < questionCount; index += 1) {
    const answer = parsed.data.answers[String(index)];
    if (answer !== undefined) answers[String(index)] = answer;
  }
  const skipped = parsed.data.skipped_question_indices;
  const validSkipped = skipped.every((index, position) => index < questionCount && (position === 0 || skipped[position - 1] < index) && answers[String(index)] === undefined);
  return validSkipped ? { ...parsed.data, answers, skipped_question_indices: skipped } : emptyQuizState(generation, questionCount);
}

export function quizRunComplete(state: QuizState): boolean {
  const skipped = new Set(state.skipped_question_indices);
  return state.active_question_indices.every((index) => state.answers[String(index)] !== undefined || skipped.has(index));
}

export function firstUnansweredPosition(state: QuizState): number {
  const skipped = new Set(state.skipped_question_indices);
  const position = state.active_question_indices.findIndex((index) => state.answers[String(index)] === undefined && !skipped.has(index));
  return position < 0 ? 0 : position;
}

export function quizResults(quiz: Quiz, state: QuizState) {
  const missed: number[] = [];
  const skipped: number[] = [];
  const skippedSet = new Set(state.skipped_question_indices);
  let correct = 0;
  quiz.questions.forEach((question, index) => {
    if (skippedSet.has(index)) skipped.push(index);
    else if (state.answers[String(index)] === question.correct_option_index) correct += 1;
    else missed.push(index);
  });
  return { correct, missed, skipped, total: quiz.questions.length, percentage: Math.round((correct / quiz.questions.length) * 100) };
}

export function submitLocalAnswer(state: QuizState, questionIndex: number, selectedOptionIndex: number): QuizState {
  return { ...state, answers: { ...state.answers, [String(questionIndex)]: selectedOptionIndex } };
}

export function skipLocalQuestion(state: QuizState, questionIndex: number): QuizState {
  return { ...state, skipped_question_indices: [...new Set([...state.skipped_question_indices, questionIndex])].sort((a, b) => a - b) };
}

export function retakeLocalQuiz(quiz: Quiz, state: QuizState, mode: QuizRetakeMode): QuizState {
  if (mode === "all") return emptyQuizState(state.generation, quiz.questions.length);
  const result = quizResults(quiz, state);
  const missed = [...result.missed, ...result.skipped].sort((a, b) => a - b);
  const answers = { ...state.answers };
  for (const index of missed) delete answers[String(index)];
  return { generation: state.generation, mode: "missed", active_question_indices: missed, answers, skipped_question_indices: [] };
}

export interface OptionFeedback {
  /** "right": chosen and correct; "correct": the correct one, not chosen; "not_quite": chosen, wrong. */
  verdict: "right" | "correct" | "not_quite" | null;
  text: string | null;
}

/** What shows under an option once answered, as NotebookLM does; older quizzes' one explanation goes under the correct option. */
export function optionFeedback(question: QuizQuestion, index: number, chosen: number): OptionFeedback {
  const correct = index === question.correct_option_index;
  const verdict = correct ? (index === chosen ? "right" : "correct") : index === chosen ? "not_quite" : null;
  const rationale = question.option_rationales?.[index];
  const text = rationale ?? (correct ? question.explanation_text : null);
  return { verdict, text };
}
