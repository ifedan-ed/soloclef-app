// / saved prompts in the question box (plan §2.3): the person's and the
// account's prompts (GET /api/v1/prompts), picked from a panel docked
// above the box and put into the text the way the web's composer puts them
// (the website's components/assistant-ui/thread.tsx, handleActionSelect): a
// prompt with `{selection}` takes the text typed so far in its place; any
// other goes in front of it.
export type SavedPrompt = { id: number; name: string; prompt: string; mode: string };

/** The `/query` being typed at the end of the text, or null. */
export function promptTrigger(text: string): { start: number; query: string } | null {
  const at = text.lastIndexOf("/");
  if (at < 0) return null;
  if (at > 0 && !/\s/.test(text[at - 1])) return null;
  const query = text.slice(at + 1);
  if (/[\s\n]/.test(query)) return null;
  return { start: at, query };
}

/** The prompts whose name holds the query (the web's filter). */
export function filterPrompts<P extends { name: string }>(prompts: readonly P[], query: string): P[] {
  const needle = query.toLowerCase();
  return needle ? prompts.filter((p) => p.name.toLowerCase().includes(needle)) : [...prompts];
}

/** The text after a prompt is chosen: the trigger taken out, then the web's rule. */
export function applyPrompt(text: string, trigger: { start: number }, prompt: string): string {
  const userText = text.slice(0, trigger.start).trimEnd();
  if (prompt.includes("{selection}")) return prompt.replace("{selection}", () => userText);
  return userText ? `${prompt}\n\n${userText}` : prompt;
}
