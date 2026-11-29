// The chat messages behind "Explain" on a Studio output, worded as the web's
// (the website's features/notebooks/lib/explain-messages.ts and the
// "explain" and "mind_map" messages): a flashcard, a quiz question, a
// passage of a report, a mind-map topic. The text goes in as it is, TeX
// included.
/** A selected passage is cut to 1500 characters for the chat (the web's). docs/limits.md, "Studio". */
export const MAX_PASSAGE_CHARS = 1500;

export function flashcardExplainMessage(card: { front: string; back: string }): string {
  return `I'm reviewing flashcards based on the source material and I'd like to expand my understanding of one of them.\n\nOn the front it reads: "${card.front.trim()}"\nThe answer on the back reads: "${card.back.trim()}"\n\nExplain this topic in more detail.`;
}

export function quizExplainMessage(question: { question: string; options: readonly string[]; correct: number; chosen: number }): string {
  const q = question.question.trim();
  const option = (question.options[question.chosen] ?? "").trim();
  if (question.chosen === question.correct) return `I am taking a quiz on this material and was given this question: "${q}"\n\nI chose the correct answer: "${option}"\n\nHelp me understand more about this topic.`;
  const correct = (question.options[question.correct] ?? "").trim();
  return `I am taking a quiz on this material and was given this question: "${q}"\n\nI chose "${option}", but the correct answer is "${correct}"\n\nHelp me understand more about this topic.`;
}

/** A selected passage, whitespace folded and cut to a chat-sized quote. */
export function passageForChat(text: string, max = MAX_PASSAGE_CHARS): string {
  const folded = text.replace(/\s+/g, " ").trim();
  if (folded.length <= max) return folded;
  return `${folded.slice(0, max - 1).trimEnd()}…`;
}

export function reportPassageMessage(report: { title: string; passage: string }): string {
  return `I'm reading the report "${report.title.trim()}". This part says: "${passageForChat(report.passage)}"\n\nExplain this in more detail.`;
}

/** A mind-map topic tapped: the centre, or a branch in the centre's context. */
export function mindMapAskMessage(topic: string, root: string | null): string {
  return root === null ? `Discuss what these sources say about ${topic}.` : `Discuss what these sources say about ${topic}, in the larger context of ${root}.`;
}
