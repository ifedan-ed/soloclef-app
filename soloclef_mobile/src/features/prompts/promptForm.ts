// A saved prompt's form (the web's PromptsContent): what a prompt needs
// before it is sent, and the two modes in words.
/** A prompt's name is at most 200 characters (PromptCreate's maxLength). docs/limits.md, "Account". */
export const PROMPT_NAME_MAX = 200;

/** Where the selected text goes in a template; without it the text is appended. */
export const SELECTION_TOKEN = "{selection}";

export type PromptMode = "transform" | "explore";

export const PROMPT_MODES: { value: PromptMode; label: string; detail: string }[] = [
  { value: "transform", label: "Transform", detail: "Rewrites or modifies your text" },
  { value: "explore", label: "Explore", detail: "Answers a question about your text" },
];

export type PromptForm = { name: string; prompt: string; mode: PromptMode };

export const EMPTY_PROMPT: PromptForm = { name: "", prompt: "", mode: "transform" };

/** Why the form can't be sent yet, or null. */
export function promptProblem(form: PromptForm): string | null {
  if (!form.name.trim() || !form.prompt.trim()) return "Name and prompt are required";
  if (form.name.trim().length > PROMPT_NAME_MAX) return `The name is at most ${PROMPT_NAME_MAX} characters`;
  return null;
}

/** The body the server takes: trimmed, with the mode. A prompt is the person's own; nothing is shared. */
export function promptBody(form: PromptForm) {
  return { name: form.name.trim(), prompt: form.prompt.trim(), mode: form.mode };
}

/** The web clamps a long prompt and offers See more past this many characters. docs/limits.md, "Account". */
export const PROMPT_CLAMP_CHARS = 100;
