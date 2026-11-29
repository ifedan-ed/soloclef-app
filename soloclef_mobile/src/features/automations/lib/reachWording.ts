// One set of words for an automation's reach fields, the same as the web's
// lib/automations/reach-wording.ts: the builder's task card and the chat's
// draft card label the same settings, and two names for one field (it was
// "Answer only from notebook" here and "Notebook" there) made people wonder
// whether they were different settings.

/** "Answer from": the one notebook a task's answers come from, or any. */
export const ANSWER_FROM = {
  label: "Answer from",
  any: "Any notebook",
  hint: (picked: boolean) => (picked ? "Only that notebook's switched-on sources." : "Any of your notebooks."),
} as const;

/** Where each run's result is kept as a note, if anywhere. */
export const SAVE_RESULT_TO = {
  label: "Save each result as a note in",
  none: "Don't save",
  hint: (picked: boolean) => (picked ? "Each run's result is added there as a note." : "Results stay on the run's page."),
} as const;

export const EMAIL_RESULT_LABEL = "Email me each result";
