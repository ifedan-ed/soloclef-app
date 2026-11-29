// A flashcard deck as the backend saves it, and the study state the server
// keeps for it (which cards were marked "Got it" or "Needs review", the
// order): a port of the web's formats/flashcards/{schema,study-state,
// card-order}.ts. tests/web/study.test.ts runs both.
import { z } from "zod";

import { parseStudyText } from "./studyText";

/** A deck has 5 to 100 cards (the server's). docs/limits.md, "Studio". */
export const FLASHCARDS_MIN_CARDS = 5;
export const FLASHCARDS_MAX_CARDS = 100;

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

function boundedText(name: string, maximum: number) {
  return z
    .string()
    .refine((value) => value.trim().length > 0, `${name} must not be empty`)
    .refine((value) => codePointLength(value) <= maximum, `${name} is too long`)
    .refine((value) => !hasUnsupportedControlCharacter(value), `${name} has control characters`)
    .refine((value) => parseStudyText(value) !== null, `${name} has invalid LaTeX delimiters`);
}

function normalizeRecallTarget(value: string): string {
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

export const flashcardSchema = z.object({ front_text: boundedText("Front", 4_000), back_text: boundedText("Back", 12_000), hint_text: boundedText("Hint", 2_000).optional() }).strict();

export const flashcardDeckSchema = z
  .object({
    schema_version: z.literal(1),
    title: z
      .string()
      .refine((value) => value.trim().length > 0, "Title must not be empty")
      .refine((value) => codePointLength(value) <= 200, "Title is too long")
      .refine((value) => !value.includes("\n") && !value.includes("\r") && !hasUnsupportedControlCharacter(value), "Title contains unsupported content"),
    cards: z.array(flashcardSchema).min(FLASHCARDS_MIN_CARDS).max(FLASHCARDS_MAX_CARDS),
  })
  .strict()
  .superRefine((deck, context) => {
    const seen = new Set<string>();
    deck.cards.forEach((card, index) => {
      const normalized = normalizeRecallTarget(card.front_text);
      if (seen.has(normalized)) context.addIssue({ code: "custom", path: ["cards", index, "front_text"], message: "Duplicate card front" });
      seen.add(normalized);
    });
  });

export type FlashcardDeck = z.infer<typeof flashcardDeckSchema>;

export const flashcardMarkSchema = z.enum(["good", "again"]);
export const flashcardStudyStateSchema = z
  .object({ generation: z.number().int().positive(), marks: z.record(z.string(), flashcardMarkSchema), order: z.array(z.number().int().nonnegative()).max(FLASHCARDS_MAX_CARDS) })
  .strict();

export type FlashcardMark = z.infer<typeof flashcardMarkSchema>;
export type FlashcardStudyState = z.infer<typeof flashcardStudyStateSchema>;

/** The saved state if it is this generation's and whole, else a fresh one in the deck's order. */
export function normalizeFlashcardStudyState(value: unknown, generation: number, cardCount: number): FlashcardStudyState {
  const canonicalOrder = Array.from({ length: cardCount }, (_, index) => index);
  const parsed = flashcardStudyStateSchema.safeParse(value);
  const marks: Record<string, FlashcardMark> = {};
  if (parsed.success && parsed.data.generation === generation && parsed.data.order.length === cardCount && [...parsed.data.order].sort((left, right) => left - right).every((index, position) => index === position)) {
    for (let index = 0; index < cardCount; index += 1) {
      const mark = parsed.data.marks[String(index)];
      if (mark) marks[String(index)] = mark;
    }
    return { generation, marks, order: parsed.data.order };
  }
  return { generation, marks, order: canonicalOrder };
}

/** Where to open: the first card not yet marked, in the deck's order. */
export function firstUnseenCard(state: FlashcardStudyState): number {
  for (let position = 0; position < state.order.length; position += 1) if (!state.marks[String(state.order[position])]) return position;
  return 0;
}

export function flashcardProgressCounts(state: FlashcardStudyState, cardCount: number) {
  let remembered = 0;
  let missed = 0;
  for (let index = 0; index < cardCount; index += 1) {
    const mark = state.marks[String(index)];
    if (mark === "good") remembered += 1;
    if (mark === "again") missed += 1;
  }
  return { remembered, missed, unseen: cardCount - remembered - missed };
}

/** Fisher–Yates; `random` is injectable for tests. */
export function shuffledCardOrder(cardCount: number, random = Math.random): number[] {
  const order = Array.from({ length: cardCount }, (_, index) => index);
  for (let index = order.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    [order[index], order[swapIndex]] = [order[swapIndex], order[index]];
  }
  return order;
}

/** The state after a mark, as the server would answer it. */
export function markedLocally(state: FlashcardStudyState, cardIndex: number, mark: FlashcardMark | null): FlashcardStudyState {
  const marks = { ...state.marks };
  if (mark === null) delete marks[String(cardIndex)];
  else marks[String(cardIndex)] = mark;
  return { ...state, marks };
}
