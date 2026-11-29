// The website's docs, as the app carries them: converted at build time by
// scripts/sync-web.mjs into docs.json (one Markdown page per MDX page, the
// web's components turned into Markdown; what points at a way to pay left
// out, decision 11). Links inside the docs point at the website; helpLinkTarget keeps the
// ones to other docs pages inside the app. The pages are made from the
// default server's website (DOCS.brand.siteUrl); with another server chosen,
// their links and pictures are that server's own (onServerSite).
import { isDefaultServer, serverUrl } from "../../lib/api/server";
import type { IconName } from "../../ui/icons";
import raw from "./docs.json";

export type DocPage = { title: string; description: string; icon: string; markdown: string };
export type DocGroup = { title: string | null; pages: string[] };
export type Docs = { generatedBy: string; sourceHash: string; brand: { name: string; siteUrl: string }; groups: DocGroup[]; pages: Record<string, DocPage> };

export const DOCS: Docs = raw as Docs;

/**
 * Where a link in a docs page goes: another docs page (its slug; a heading
 * after # is dropped), the browser, or nowhere (a heading on the same page:
 * the page is short enough to scroll to it).
 */
export function helpLinkTarget(url: string, siteUrl = DOCS.brand.siteUrl): { page: string } | { browser: string } | { stay: true } {
  if (url.startsWith("#")) return { stay: true };
  const docs = `${siteUrl}/docs`;
  if (url === docs || url.startsWith(`${docs}/`) || url.startsWith(`${docs}#`)) {
    const rest = url.slice(docs.length).replace(/^\//, "").split("#")[0].split("?")[0];
    const slug = rest === "" || rest === "index" ? "overview" : rest;
    return slug in DOCS.pages ? { page: slug } : { browser: url };
  }
  return { browser: url };
}

/**
 * The website the docs' links go to: the chosen server's (every Soloclef
 * server has the same pages), or, while the default server is in use, the
 * one the pages were made from (DOCS.brand.siteUrl, notes.danvics.com). A
 * docs.json made with no site address (the web's brand.json names none) has
 * its links site-relative: they go to the server's own website.
 */
export function helpSite(server: string = serverUrl()): string {
  return isDefaultServer(server) && DOCS.brand.siteUrl ? DOCS.brand.siteUrl : server;
}

/** A page's Markdown with its website addresses (absolute on `siteUrl`, or site-relative) on `site`. */
export function onServerSite(markdown: string, site: string = helpSite(), siteUrl = DOCS.brand.siteUrl): string {
  if (!siteUrl) return markdown.replace(/\]\((\/[^)\s]*)\)/g, (_m, path: string) => `](${site}${path})`);
  return site === siteUrl ? markdown : markdown.split(siteUrl).join(site);
}

/** The icon a page names in its frontmatter (lucide, the web's), as the app's icon. */
export function docIcon(name: string): IconName {
  const map: Record<string, IconName> = {
    BookOpen: "notebooks",
    Compass: "compass",
    FolderOpen: "folderOpen",
    MessageCircle: "messageCircle",
    Sparkles: "studio",
    StickyNote: "stickyNote",
    Search: "search",
    Smartphone: "phone",
    Bot: "agent",
    AlarmClock: "alarm",
    Mail: "mail",
    Bell: "bell",
    // The pages the docs rewrite (2026-11-13) added: connections, models,
    // memory and instructions, account and security.
    Plug: "connector",
    Cpu: "model",
    Brain: "memory",
    KeyRound: "key",
    ShieldCheck: "shieldCheck",
    CircleHelp: "help",
  };
  return map[name] ?? "document";
}
