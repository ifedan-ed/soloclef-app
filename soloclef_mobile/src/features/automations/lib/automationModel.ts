// Words for an automation's model, as the website says them
// (soloclef_web/lib/automations/automation-model.ts). A model is the id the
// account's chat-model menu lists it under (GET /api/v1/users/me/chat-model:
// a proxy name, or "own:<n>" for a model of one of the account's own
// connections), shown by its label. "None chosen" is null: each run then
// uses the account's chat model as it is when the run starts. Pure:
// tests/automations-models.test.ts.
import type { ModelChoice } from "../../settings/api";
import { optionLabel, ownMark } from "../../settings/models/modelChoice";

/** The value the picker uses for "none chosen". */
export const ACCOUNT_MODEL = "";

/** An own model's id: a number, which says nothing to a person. */
const OWN_ID = /^own:\d+$/;

/**
 * What "none chosen" stands for: the account's chat model, named, so the
 * person sees which model that is today. It is read again when each run
 * starts, so the name is "currently", not a promise.
 */
export function accountModelLine(chatModel: ModelChoice | undefined): string {
  if (!chatModel || chatModel.model === null) return "Whichever model answers your chat when the run starts";
  const label = optionLabel(chatModel.models, chatModel.model);
  return chatModel.available ? `Currently ${label}` : `Currently ${label}, which is no longer offered`;
}

/**
 * Why a chosen name would fail a run, or null when it would not. A name the
 * proxy has stopped listing is kept and said, never swapped for another
 * model: the server refuses it on save with the same meaning.
 */
export function withdrawnSentence(chatModel: ModelChoice | undefined, name: string | null): string | null {
  if (!chatModel || name === null) return null;
  if (chatModel.models.some((option) => option.id === name)) return null;
  return OWN_ID.test(name) ? "The model from your own connection is no longer offered. Choose another model." : `${name} is no longer offered. Choose another model.`;
}

export type AutomationModelOption = { value: string; label: string; detail?: string };

/**
 * The picker's options: "Your chat model" first (with today's model in its
 * line), then the menu, with a chosen model the menu no longer lists kept at
 * the end so it shows (and can be changed) rather than vanishing.
 */
export function automationModelOptions(chatModel: ModelChoice | undefined, chosen: string | null): AutomationModelOption[] {
  const options: AutomationModelOption[] = [{ value: ACCOUNT_MODEL, label: "Your chat model", detail: accountModelLine(chatModel) }];
  for (const option of chatModel?.models ?? []) options.push({ value: option.id, label: option.label, detail: ownMark(option) });
  if (chosen !== null && !options.some((o) => o.value === chosen)) options.push({ value: chosen, label: chatModel ? optionLabel(chatModel.models, chosen) : chosen, detail: "No longer offered" });
  return options;
}

/** The automation's model in words, for the summary: its label, or the account's model. */
export function modelWords(chatModel: ModelChoice | undefined, chosen: string | null): string {
  if (chosen === null) return `Your chat model (${accountModelLine(chatModel).replace(/^Currently /, "")})`;
  return chatModel ? optionLabel(chatModel.models, chosen) : chosen;
}
