// Where tapping an Inbox item goes (plan §2.9: "Tapping an item opens the
// target"), as the web's NotificationsDropdown decides it
// (soloclef_web/features/inbox-targets/lib/inbox-target.ts): a Studio
// output opens its notebook on Studio; an automation run opens that run; a
// mail draft follows its link; an upload or a connector sync opens nothing
// (it is only marked read); an App Store update ("Soloclef 1.2.0 is out")
// opens the App Store listing. A mail draft's link is a page of the website
// (`/dashboard/notebooks/11`); the pages the app has are mapped to its own
// routes, the rest open in the browser sheet.
import type { InboxItem } from "../../lib/api/models";

export type Target =
  /** A route of this app. */
  | { kind: "app"; href: string }
  /** A page to open in the browser sheet. */
  | { kind: "web"; href: string }
  /** The app's App Store listing (lib/appStore): its own address, never the row's. */
  | { kind: "appStore" };

type Context = {
  /** The website, for a web page the app does not have (lib/api/server.ts websiteUrl). */
  websiteUrl: (path: string) => string;
};

function metadataOf(item: Pick<InboxItem, "metadata">): Record<string, unknown> {
  return item.metadata && typeof item.metadata === "object" ? (item.metadata as Record<string, unknown>) : {};
}

/** The website's settings pages (/dashboard/settings/<page>) that the app has. */
const SETTINGS_PAGES: Record<string, string> = {
  profile: "/you/profile",
  appearance: "/you/appearance",
  "api-key": "/you/api-access",
  prompts: "/you/prompts",
  memory: "/you/memory",
  connectors: "/settings/connectors",
  models: "/settings/models",
  instructions: "/settings/instructions",
  "public-links": "/settings/public-links",
  automations: "/automations",
};

/**
 * A page of the website as a route of this app, or null when the app has no
 * such page. The website's pages are /dashboard/…; a link written before
 * workspaces were removed has a workspace number after /dashboard/, which
 * the website redirects and the app reads past the same way.
 */
export function webPathToApp(path: string): { href: string } | null {
  const clean = path.split(/[?#]/)[0].replace(/\/+$/, "") || "/";
  if (clean === "/docs") return { href: "/help" };
  const doc = clean.match(/^\/docs\/([\w-]+)$/);
  if (doc) return { href: `/help/${doc[1]}` };
  const dashboard = clean.match(/^\/dashboard(?:\/\d+)?(?:\/(.*))?$/);
  if (!dashboard) return null;
  const rest = dashboard[1] ?? "";
  if (rest === "" || rest === "notebooks") return { href: "/" };
  const notebook = rest.match(/^notebooks\/(\d+)$/);
  if (notebook) return { href: `/notebook/${notebook[1]}` };
  if (rest === "notes") return { href: "/notes" };
  if (rest === "automations") return { href: "/automations" };
  const automation = rest.match(/^automations\/(\d+)$/);
  if (automation) return { href: `/automation/${automation[1]}` };
  if (rest === "logs") return { href: "/settings/activity" };
  // Drafts waiting: where a waiting mail draft's row links (soloclef_assistant/maildraftnotice).
  if (rest === "mail/drafts") return { href: "/mail/drafts" };
  const settings = rest.match(/^(?:settings|user-settings)\/([\w-]+)$/);
  if (settings && SETTINGS_PAGES[settings[1]]) return { href: SETTINGS_PAGES[settings[1]] };
  return null;
}

/**
 * Where a page of the website goes: the app's own page when it has one, else
 * the website's. Only a path on the site counts: "//host" and "/\\host" leave
 * it (browsers read either as another host), and a link with a space in it is
 * not one the server writes, so neither opens anything.
 */
export function sitePathTarget(link: unknown, ctx: Context): Target | null {
  if (typeof link !== "string" || !/^\/(?![/\\])\S*$/.test(link)) return null;
  const app = webPathToApp(link);
  return app ? { kind: "app", href: app.href } : { kind: "web", href: ctx.websiteUrl(link) };
}

function positiveId(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : null;
}

/** Where tapping the item goes, or null when a tap only marks it read. */
export function itemTarget(item: Pick<InboxItem, "type" | "metadata">, ctx: Context): Target | null {
  const meta = metadataOf(item);
  switch (item.type) {
    case "studio_output": {
      const notebook = positiveId(meta.notebook_id);
      return notebook ? { kind: "app", href: `/notebook/${notebook}?pane=studio` } : null;
    }
    case "automation_run": {
      const automation = positiveId(meta.automation_id);
      const run = positiveId(meta.run_id);
      return automation && run ? { kind: "app", href: `/automation/${automation}/runs/${run}` } : null;
    }
    case "mail_draft":
      // A web path the mail feature gives, or none.
      return sitePathTarget(meta.link, ctx);
    case "app_update":
      // soloclef_notify's AppUpdated; the row's store_url is the website's, this app opens its own listing.
      return { kind: "appStore" };
    default:
      return null;
  }
}
