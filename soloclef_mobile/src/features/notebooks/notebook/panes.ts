// Which pane a notebook opens on (plan §1): Chat, unless the notebook has no
// sources yet (then Sources), or a link asked for one.
import type { Notebook } from "../../../lib/api/models";

export const PANES = ["sources", "chat", "studio"] as const;
export type Pane = (typeof PANES)[number];

export function isPane(value: unknown): value is Pane {
  return typeof value === "string" && (PANES as readonly string[]).includes(value);
}

export function firstPane(notebook: Pick<Notebook, "source_count"> | undefined, asked: unknown): Pane {
  if (isPane(asked)) return asked;
  if (notebook && !(notebook.source_count ?? 0)) return "sources";
  return "chat";
}
