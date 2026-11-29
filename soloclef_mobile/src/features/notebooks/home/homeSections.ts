// What the Notebooks home shows, as the web's home does
// (the website's features/notebooks/lib/home-filter.ts, notebook-cover.ts,
// relative-time.ts' icons, notebook-dates.ts): "All" is the featured notebooks, then every notebook
// newest first; "Recent" only the RECENT_LIMIT most recently used, with no
// featured row. tests/home-sections-web.test.ts runs the web's own file
// against this one.
import type { Notebook } from "../../../lib/api/models";

export type HomeTab = "all" | "recent";

/** "Recent" shows the 12 most recently used notebooks (the web's RECENT_LIMIT). docs/limits.md, "Mirrored from the server". */
export const RECENT_LIMIT = 12;

type Listed = Pick<Notebook, "id" | "title" | "updated_at" | "featured">;

function matches(notebook: Listed, query: string): boolean {
  const needle = query.trim().toLocaleLowerCase();
  return !needle || notebook.title.toLocaleLowerCase().includes(needle);
}

function byUpdated(a: Listed, b: Listed): number {
  return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime() || b.id - a.id;
}

export function homeSections<N extends Listed>(notebooks: readonly N[], tab: HomeTab, query = ""): { featured: N[]; notebooks: N[] } {
  const visible = notebooks.filter((n) => matches(n, query)).sort(byUpdated);
  if (tab === "recent") return { featured: [], notebooks: visible.slice(0, RECENT_LIMIT) };
  return { featured: visible.filter((n) => n.featured), notebooks: visible };
}

/** The web's emoji choices (relative-time.ts' NOTEBOOK_ICONS): Customize's grid, and a new notebook's emoji from the clock. */
export const NOTEBOOK_ICONS = ["📓", "📚", "🧪", "🧠", "🗂️", "🔬", "💡", "🧭", "🩺", "📊", "🌍", "✏️"];

/** What a notebook with no emoji shows, as on the web's cards, header and search (`notebook.icon || "📓"`), so it looks the same on both. */
export const FALLBACK_ICON = "📓";

export function notebookIcon(notebook: { icon?: string | null }): string {
  return notebook.icon || FALLBACK_ICON;
}

/** A featured card's soft cover: the web's amber, sky, emerald, rose, violet, teal, orange and indigo 100 (Tailwind 4), and in dark their 950 at 60% over the card. */
const COVERS_LIGHT = ["#fef3c6", "#dff2fe", "#d0fae5", "#ffe4e6", "#ede9fe", "#cbfbf1", "#ffedd4", "#e0e7ff"];
const COVERS_DARK = ["#33180a", "#0c2536", "#09241e", "#370a18", "#251148", "#0a2525", "#32150d", "#1b1937"];

export function notebookCover(notebookId: number, scheme: "light" | "dark"): string {
  const covers = scheme === "dark" ? COVERS_DARK : COVERS_LIGHT;
  return covers[Math.abs(notebookId) % covers.length];
}

/** "Sep 23, 2026"; an unreadable date gives "". */
export function notebookDate(iso: string | null | undefined, locale = "en-US"): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(date);
}

/** "8 of 10 sources on", "3 sources", "No sources" — the header's chip and a card's line. */
export function sourcesLine(n: Pick<Notebook, "source_count" | "enabled_source_count">, withEnabled: boolean): string {
  const total = n.source_count ?? 0;
  if (!total) return "No sources";
  const on = n.enabled_source_count ?? total;
  if (withEnabled && on !== total) return `${on} of ${total} sources on`;
  return total === 1 ? "1 source" : `${total} sources`;
}

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 365 * 24 * 3600],
  ["month", 30 * 24 * 3600],
  ["week", 7 * 24 * 3600],
  ["day", 24 * 3600],
  ["hour", 3600],
  ["minute", 60],
];

/** "3 days ago", "yesterday": coarse, never in the future (the web's relativeTime). Hermes without Intl.RelativeTimeFormat gets the English. */
export function relativeTime(iso: string, locale = "en-US", now: Date = new Date()): string {
  const seconds = Math.max(0, (now.getTime() - new Date(iso).getTime()) / 1000);
  const format = typeof Intl.RelativeTimeFormat === "function" ? new Intl.RelativeTimeFormat(locale, { numeric: "auto" }) : null;
  for (const [unit, size] of UNITS) {
    if (seconds >= size) {
      const n = Math.floor(seconds / size);
      return format ? format.format(-n, unit) : `${n} ${unit}${n === 1 ? "" : "s"} ago`;
    }
  }
  return format ? format.format(0, "second") : "now";
}
