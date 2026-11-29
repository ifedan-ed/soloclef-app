// Flashcard and quiz progress (plan §3.3): a mark, a shuffle, an answer, a
// skip or a retake shows at once on the phone and goes to the server
// through the outbox, so studying carries on offline and the server has it
// when the connection is back. The server keeps one state per person; what
// it answers (or the manifest read again later) replaces the phone's copy.
// A deck or quiz revised meanwhile (a 409) makes the outbox keep the refusal
// and the viewer reads the manifest again. Through a public link
// (studioAccess.tsx) the moves stay on the page: nothing is sent.
import { useQueryClient } from "@tanstack/react-query";

import { route } from "../../lib/api/typed";
import { send as sendToServer } from "../../lib/outbox/outbox";
import { type FlashcardMark, type FlashcardStudyState, markedLocally } from "../../lib/studio/flashcards";
import type { ArtifactManifest } from "../../lib/studio/manifest";
import { type Quiz, type QuizRetakeMode, type QuizState, retakeLocalQuiz, skipLocalQuestion, submitLocalAnswer } from "../../lib/studio/quiz";
import { manifestKey, type StudioScope } from "./queries";
import { useStudioAccess } from "./studioAccess";

type Where = { scope: StudioScope; artifactId: number; generation: number };

/** The study state's routes are the artifact's own (no workspace: every artifact is its account's). */
function artifactPath(where: Where, tail: string): string {
  return route(`/api/v1/artifacts/{artifact_id}/${tail}` as "/api/v1/artifacts/{artifact_id}/flashcard-progress", { artifact_id: where.artifactId });
}

export function useFlashcardProgress(where: Where) {
  const queryClient = useQueryClient();
  const local = useStudioAccess().public;
  const show = (state: FlashcardStudyState) => {
    if (!local) queryClient.setQueryData<ArtifactManifest>(manifestKey(where.scope, where.artifactId), (m) => (m ? { ...m, flashcard_study_state: state } : m));
  };
  const send: typeof sendToServer = (...args) => (local ? Promise.resolve() : sendToServer(...args));
  return {
    mark(state: FlashcardStudyState, cardIndex: number, mark: FlashcardMark | null): FlashcardStudyState {
      const next = markedLocally(state, cardIndex, mark);
      show(next);
      void send("PATCH", artifactPath(where, "flashcard-progress"), { generation: where.generation, card_index: cardIndex, mark }, { label: "Flashcard mark", key: `flashcard:${where.artifactId}:${cardIndex}` });
      return next;
    },
    shuffle(state: FlashcardStudyState, order: number[]): FlashcardStudyState {
      const next = { ...state, order };
      show(next);
      void send("PUT", artifactPath(where, "flashcard-order"), { generation: where.generation, order }, { label: "Shuffle flashcards", key: `flashcard-order:${where.artifactId}` });
      return next;
    },
    reset(state: FlashcardStudyState): FlashcardStudyState {
      const next = { ...state, marks: {} };
      show(next);
      void send("DELETE", `${artifactPath(where, "flashcard-progress")}?generation=${where.generation}`, undefined, { label: "Reset flashcard progress", key: `flashcard-reset:${where.artifactId}` });
      return next;
    },
  };
}

export function useQuizProgress(where: Where) {
  const queryClient = useQueryClient();
  const local = useStudioAccess().public;
  const show = (state: QuizState) => {
    if (!local) queryClient.setQueryData<ArtifactManifest>(manifestKey(where.scope, where.artifactId), (m) => (m ? { ...m, quiz_state: state } : m));
  };
  const send: typeof sendToServer = (...args) => (local ? Promise.resolve() : sendToServer(...args));
  return {
    answer(state: QuizState, questionIndex: number, selectedOptionIndex: number): QuizState {
      const next = submitLocalAnswer(state, questionIndex, selectedOptionIndex);
      show(next);
      void send("PUT", artifactPath(where, "quiz-answer"), { generation: where.generation, question_index: questionIndex, selected_option_index: selectedOptionIndex }, { label: "Quiz answer", key: `quiz-answer:${where.artifactId}:${questionIndex}` });
      return next;
    },
    skip(state: QuizState, questionIndex: number): QuizState {
      const next = skipLocalQuestion(state, questionIndex);
      show(next);
      void send("PUT", artifactPath(where, "quiz-skip"), { generation: where.generation, question_index: questionIndex }, { label: "Skip a quiz question", key: `quiz-skip:${where.artifactId}:${questionIndex}` });
      return next;
    },
    retake(quiz: Quiz, state: QuizState, mode: QuizRetakeMode): QuizState {
      const next = retakeLocalQuiz(quiz, state, mode);
      show(next);
      void send("POST", artifactPath(where, "quiz-retake"), { generation: where.generation, mode }, { label: "Retake the quiz" });
      return next;
    },
  };
}
