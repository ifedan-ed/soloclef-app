// One job's model, as every model route answers it (/users/me/chat-model,
// /quick-model, /studio-model and the two of /model-roles): the account's
// choice by the model proxy's own name (or "own:<n>", a model of one of the
// account's own connections), what does the job now, whether the proxy still
// offers it, the server's default, and the menu. The same rules as the
// website's features/model-choice/model-choice.ts and chat-model/model-option.ts,
// so a picker reads the same on both.
import type { ModelChoice } from "../api";

export type ModelOption = ModelChoice["models"][number];

/** The id shape the server gives a model of the account's own connection. */
const OWN_ID = /^own:\d+$/;

/** The value a picker uses for "no choice of my own": the server's default (sent as null). */
export const DEFAULT_CHOICE = "";

/**
 * What a menu shows for an id: its label when listed. A model withdrawn
 * since it was chosen shows its proxy name; an own model's id says nothing
 * to a person, so it is described instead.
 */
export function optionLabel(models: readonly ModelOption[], id: string): string {
  const listed = models.find((option) => option.id === id);
  if (listed) return listed.label;
  return OWN_ID.test(id) ? "a model from one of your connections" : id;
}

/** The second line that marks an own model as the account's: whose and where. */
export function ownMark(option: ModelOption): string | undefined {
  if (!option.own) return undefined;
  return option.connection ? `Your connection · ${option.connection}` : "Your connection";
}

/**
 * The "no choice" option's words: today's default, by name. Quick tasks and
 * Studio follow the chat model; vision the server's own model, when it
 * names one.
 */
export function defaultLabel(choice: ModelChoice, source: "server" | "chat" = "server"): string {
  const named = choice.default === null ? null : optionLabel(choice.models, choice.default);
  if (source === "chat") return `Same as chat model (${named ?? "none"})`;
  return named === null ? "Server default (none set)" : `Server default (${named})`;
}

/**
 * Why the job can't be done right now, or null when it can. A job with no
 * model at all (nothing chosen and none named by the server) is not a fault:
 * the server just doesn't do it until one is chosen.
 */
export function unavailableSentence(choice: ModelChoice): string | null {
  if (choice.available || choice.model === null) return null;
  return choice.selected !== null
    ? `The model you chose, ${optionLabel(choice.models, choice.model)}, is no longer offered. Choose another model.`
    : `The default model, ${optionLabel(choice.models, choice.model)}, is not offered. Choose a model.`;
}

/**
 * What a picker shows the moment a choice is made, before the server
 * answers: the server's own arithmetic (the choice, else the default, held
 * to the menu). null goes back to the default.
 */
export function withChoice(current: ModelChoice, name: string | null): ModelChoice {
  const model = name ?? current.default;
  return { ...current, selected: name, model, available: model !== null && current.models.some((option) => option.id === model) };
}

/** A picker's options: the default first, then the menu, with a withdrawn choice kept so it can be seen (and changed). */
export function choiceOptions(choice: ModelChoice, source: "server" | "chat" = "server"): { value: string; label: string; detail?: string }[] {
  const options = [{ value: DEFAULT_CHOICE, label: defaultLabel(choice, source) }, ...choice.models.map((m) => ({ value: m.id, label: m.label, detail: ownMark(m) }))];
  if (choice.selected !== null && !choice.models.some((m) => m.id === choice.selected)) {
    options.push({ value: choice.selected, label: optionLabel(choice.models, choice.selected), detail: "No longer offered" });
  }
  return options;
}

/** The picker's value: the account's choice, or the default option. */
export const choiceValue = (choice: ModelChoice): string => choice.selected ?? DEFAULT_CHOICE;

/** What is sent for a picked value: a name, or null for the default. */
export const choiceToSend = (value: string): string | null => (value === DEFAULT_CHOICE ? null : value);
