// Text another screen wants in the question box when a notebook's chat opens
// next: "Create via chat" on the Automations tab hands the person to a
// notebook with the start of an automation request already typed, the way
// the web's empty state sends them to chat. One prefill at a time; the
// composer takes it when it mounts, so a prefill nobody reaches is dropped
// by the next one.
let pending: { notebookId: number; text: string } | null = null;

export function setComposerPrefill(notebookId: number, text: string): void {
  pending = { notebookId, text };
}

/** The waiting text (for this notebook, when one is named), taken once. */
export function takeComposerPrefill(notebookId?: number): string | null {
  if (!pending) return null;
  if (notebookId !== undefined && pending.notebookId !== notebookId) return null;
  const { text } = pending;
  pending = null;
  return text;
}
