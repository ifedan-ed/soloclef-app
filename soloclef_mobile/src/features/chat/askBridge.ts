// Asking the notebook's chat from somewhere else (plan §2.2, §2.5): a
// suggested question in the source guide, Explain in a Studio viewer, a
// follow-up chip. The question is put into the box and sent; while an answer
// is still being written it is only put in the box, to send next (the web's
// NotebookAskBridge). The chat pane registers itself while it is on screen;
// a question asked before it is comes through once it mounts.
type Ask = (question: string) => void;

const panes = new Map<number, Ask>();
const waiting = new Map<number, string>();

/** The chat pane of a notebook is on screen: questions for it go here. */
export function registerAsk(notebookId: number, ask: Ask): () => void {
  panes.set(notebookId, ask);
  const held = waiting.get(notebookId);
  if (held !== undefined) {
    waiting.delete(notebookId);
    ask(held);
  }
  return () => {
    if (panes.get(notebookId) === ask) panes.delete(notebookId);
  };
}

/** Ask the notebook's chat a question (the caller brings the Chat pane in front). */
export function askNotebook(notebookId: number, question: string): void {
  const ask = panes.get(notebookId);
  if (ask) ask(question);
  else waiting.set(notebookId, question);
}
