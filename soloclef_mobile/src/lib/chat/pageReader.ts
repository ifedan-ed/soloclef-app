// What the chat's page readers answered (web_crawl, and browse_page, the
// browser reader, which writes the same form): soloclef_assistant/pagereader,
// CardPayload. The website's features/page-reader/page-reader-card.ts reads
// the same payload; tests/web/chat.test.ts holds the grouping to it.
//
// Read strictly: a result of any other shape (a call still running or
// waiting for approval, one that failed as a whole, a shape from another
// server) is not a card, and the call stays a step in the turn's trace,
// where every other process tool is.
import { z } from "zod";

/** The chat's page reader, as the model calls it. */
export const PAGE_READER_TOOL = "web_crawl";
/** The browser reader: it always asks first, and its answer is the page reader's. */
export const BROWSER_READER_TOOL = "browse_page";

/** Whether a tool's finished result is a page reader's card. */
export function readsPages(toolName: string): boolean {
  return toolName === PAGE_READER_TOOL || toolName === BROWSER_READER_TOOL;
}

// "empty" answered with no readable text; "failed" could not be fetched at
// all. The card tells them apart because only the second may be worth
// asking for again.
const pageSchema = z.object({
  url: z.string(),
  status: z.enum(["success", "empty", "failed"]),
  /** At most the first 500 characters of the page's text. */
  content_preview: z.string().optional(),
  /** Why the page has no text, in the reader's own sentence (never the page's). */
  error: z.string().optional(),
});
export type PageReaderPage = z.infer<typeof pageSchema>;

const cardSchema = z.object({
  status: z.literal("completed"),
  pages: z.array(pageSchema).min(1),
  succeeded: z.number().int().nonnegative(),
  total: z.number().int().positive(),
});
export type PageReaderCard = z.infer<typeof cardSchema>;

// A finished call's result is one object for the life of the answer
// (turnBuilder.ts sets it once) and the grouping asks about it on every
// streamed token, so its reading is kept by that object (as figures.ts).
const parsed = new WeakMap<object, PageReaderCard | null>();

/** The card for a tool result, or null when it is not one. Never throws. */
export function parsePageReaderCard(result: unknown): PageReaderCard | null {
  if (typeof result !== "object" || result === null || Array.isArray(result)) return null;
  const kept = parsed.get(result);
  if (kept !== undefined) return kept;
  const reading = cardSchema.safeParse(result);
  const card = reading.success ? reading.data : null;
  parsed.set(result, card);
  return card;
}

/** "Read 2 of 3 pages", "Read 1 page", "Could not read 2 pages": the card's heading (the web's words). */
export function pageReaderSummary(card: Pick<PageReaderCard, "succeeded" | "total">): string {
  const { succeeded, total } = card;
  const pages = total === 1 ? "page" : "pages";
  if (succeeded === 0) return total === 1 ? "Could not read the page" : `Could not read ${total} pages`;
  if (succeeded === total) return `Read ${total} ${pages}`;
  return `Read ${succeeded} of ${total} pages`;
}

/** A page's state in a few words: why one has no text, or nothing for one read. */
export function pageState(page: PageReaderPage): string | null {
  if (page.status === "success") return null;
  return page.error || (page.status === "empty" ? "The page had no readable text." : "The page could not be read.");
}

/**
 * An address split for display: the site and the rest of it. `href` is set
 * only for http and https, so an address the model made up in another
 * scheme is shown as text and never opens anything.
 *
 * Read with a pattern, not `new URL`: React Native's URL leaves hostname and
 * pathname unimplemented (lib/render/citations.ts hostname does the same).
 * The fragment is dropped from the rest, as the web's pathname + search does.
 */
const ADDRESS = /^(https?):\/\/(?:[^@/?#\s]*@)?([^/?#:\s]+)(?::\d+)?([^#\s]*)(?:#\S*)?$/i;

export function pageAddress(url: string): { host: string; rest: string; href: string | null } {
  const m = ADDRESS.exec(url.trim());
  if (!m) return { host: url, rest: "", href: null };
  const rest = m[3] === "/" ? "" : m[3];
  return { host: m[2].toLowerCase().replace(/^www\./, ""), rest, href: url.trim() };
}
