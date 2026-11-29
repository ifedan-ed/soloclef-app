// Where the research box can look, as the website lists it (soloclef_web/
// features/notebooks/model/research-sources.ts): the account's own keyed
// web search APIs (Exa, Tavily), the scholarly databases, and "Read a web
// page". Ids are the server's research sources
// (soloclef_api/internal/notebookresearch/sources.go). The platform scrapers
// the box used to list (the open web, Google Search, YouTube, Reddit and the
// rest) were cut from the product.
import type { IconName } from "../../../ui/Icon";

/** Scholarly sources, searched through their own APIs. */
export const ACADEMIC_SOURCE_IDS = ["pubmed", "arxiv", "medrxiv", "google_scholar"] as const;
export type AcademicSourceId = (typeof ACADEMIC_SOURCE_IDS)[number];

/** Web search APIs answered with the account's own key (its Exa or Tavily connector). */
export const WEB_API_SOURCE_IDS = ["exa", "tavily"] as const;
export type WebApiSourceId = (typeof WEB_API_SOURCE_IDS)[number];

export const RESEARCH_SOURCE_IDS = [...WEB_API_SOURCE_IDS, ...ACADEMIC_SOURCE_IDS] as const;
export type ResearchSourceId = (typeof RESEARCH_SOURCE_IDS)[number];

export function isResearchSourceId(value: unknown): value is ResearchSourceId {
  return typeof value === "string" && (RESEARCH_SOURCE_IDS as readonly string[]).includes(value);
}

export function isWebApiSourceId(value: unknown): value is WebApiSourceId {
  return typeof value === "string" && (WEB_API_SOURCE_IDS as readonly string[]).includes(value);
}

export function isAcademicSourceId(value: unknown): value is AcademicSourceId {
  return typeof value === "string" && (ACADEMIC_SOURCE_IDS as readonly string[]).includes(value);
}

/** Not a search: one pasted URL added as a source. */
export const READ_PAGE_ID = "page" as const;
export type ResearchBoxSource = ResearchSourceId | typeof READ_PAGE_ID;

export function isResearchBoxSource(value: unknown): value is ResearchBoxSource {
  return value === READ_PAGE_ID || isResearchSourceId(value);
}

/** The web group in menu order: "Read a web page" right after Exa and Tavily. */
export const WEB_GROUP_MENU_IDS: readonly ResearchBoxSource[] = [...WEB_API_SOURCE_IDS, READ_PAGE_ID];

/** The web group as searched (no Read a web page). */
export const WEB_GROUP_SOURCE_IDS: readonly ResearchSourceId[] = WEB_API_SOURCE_IDS;

export const SOURCE_GROUPS = [
  { key: "web", title: "Web", ids: WEB_GROUP_MENU_IDS },
  { key: "academic", title: "Academic", ids: ACADEMIC_SOURCE_IDS as readonly ResearchBoxSource[] },
] as const;

/**
 * Why a source can't be searched: no key connected, or not searched by this server (Google Scholar); a
 * reason this build does not know is still a reason the source can't be searched (lib/api/openEnum.ts).
 */
export type SourceUnavailableReason = "not_connected" | "not_available" | (string & {});
export type UnavailableSources = Partial<Record<ResearchSourceId, SourceUnavailableReason>>;

/** How the server reads one page; another reader than these two is described as the plain one. */
export type PageReader = "browserbase" | "crawler" | (string & {});

/** A pasted page URL the backend will accept the shape of (it checks the host). */
export function isPageUrl(value: string): boolean {
  const text = value.trim();
  if (text.length === 0 || text.length > 2048) return false;
  try {
    const url = new URL(text);
    return (url.protocol === "http:" || url.protocol === "https:") && url.hostname.length > 0;
  } catch {
    return false;
  }
}

/** The web's names (messages/en.json: notebook_research). */
export const SOURCE_NAMES: Record<ResearchBoxSource, string> = {
  exa: "Exa",
  tavily: "Tavily",
  pubmed: "PubMed",
  arxiv: "arXiv",
  medrxiv: "medRxiv / bioRxiv",
  google_scholar: "Google Scholar",
  page: "Read a web page",
};

export function sourceName(id: string): string {
  return isResearchBoxSource(id) ? SOURCE_NAMES[id] : id;
}

/** A mark per source: the web draws brand marks; the app an icon by role. */
export function sourceIcon(id: string): IconName {
  if (id === READ_PAGE_ID) return "link";
  if (isAcademicSourceId(id)) return "notebooks";
  if (isWebApiSourceId(id)) return "search";
  return "globe";
}

/**
 * Sources this server answers whatever the account has: no key, and always
 * searched (internal/notebookresearch). Every other source (Exa and Tavily,
 * which need a key, the account's or this server's; Google Scholar, which a
 * server may not search) waits for the server's word before it can be picked.
 */
export const ALWAYS_SEARCHED_IDS: readonly ResearchSourceId[] = ["pubmed", "arxiv", "medrxiv"];

/**
 * Whether a source can be picked now: null when it can, its reason when the
 * server says it can't, and "checking" while the server's answer is not in
 * (`known` false): the menu never offers Exa before it knows a key is there.
 * A key this server provides counts as connected: the server reports only a
 * source with no key at all as not_connected, so a source it leaves out is
 * available, whoever's key it searches with.
 */
export function sourceAvailability(id: ResearchSourceId, status: { known: boolean; unavailable: UnavailableSources }): SourceUnavailableReason | "checking" | null {
  const reason = status.unavailable[id];
  if (reason) return reason;
  if (!status.known && !ALWAYS_SEARCHED_IDS.includes(id)) return "checking";
  return null;
}
