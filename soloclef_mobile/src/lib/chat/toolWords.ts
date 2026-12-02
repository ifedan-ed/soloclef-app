// A tool's name as a person reads it, and a step's icon: the web's
// (the website's contracts/enums/toolIcons.tsx TOOL_DISPLAY_NAMES and
// features/chat-messages/timeline/presentation.ts ACTIVITY_ICONS), copied;
// tests/web/chat.test.ts reads the web's file and fails when a
// name there is missing or different here.
import type { IconName } from "../../ui/icons";

const TOOL_DISPLAY_NAMES: Record<string, string> = {
  // Filesystem / knowledge base
  read_file: "Read file",
  write_file: "Write file",
  edit_file: "Edit file",
  move_file: "Move file",
  rm: "Delete file",
  rmdir: "Delete folder",
  mkdir: "Create folder",
  ls: "List files",
  glob: "Find files",
  grep: "Search in files",
  write_todos: "Plan tasks",
  save_document: "Save document",
  knowledge_base: "Work in your documents",
  list_folder: "List folder",
  find_documents: "Find documents",
  read_document: "Read document",
  create_note: "Write note",
  edit_note: "Edit note",
  rename_document: "Rename document",
  move_document: "Move document",
  delete_note: "Delete note",
  create_folder: "Create folder",
  rename_folder: "Rename folder",
  move_folder: "Move folder",
  delete_folder: "Delete folder",
  // Generators
  generate_podcast: "Generate podcast",
  draw_figure: "Draw figure",
  // Only in chats saved before figures replaced images.
  generate_image: "Generate image",
  display_image: "Show image",
  // Web / search
  scrape_webpage: "Read webpage",
  web_crawl: "Read web pages",
  browse_page: "Open pages in a browser",
  // Automations
  create_automation: "Create automation",
  // Memory
  update_memory: "Update memory",
  // The chat's own searches (soloclef_assistant: documents, websearch, academic)
  search_knowledge_base: "Search your sources",
  add_sources: "Add sources",
  exa_web_search: "Search the web with Exa",
  tavily_web_search: "Search the web with Tavily",
  pubmed_search: "Search PubMed",
  arxiv_search: "Search arXiv",
  preprint_search: "Search bioRxiv and medRxiv",
  // Mail (soloclef_assistant/mailtools)
  list_email_accounts: "List your mailboxes",
  list_email_folders: "List mail folders",
  search_emails: "Search your email",
  read_email: "Read an email",
  read_email_thread: "Read a conversation",
  draft_email: "Draft an email",
  // Google Drive (soloclef_assistant/drivetools)
  search_google_drive: "Search Google Drive",
  read_google_drive_file: "Read a Drive file",
  create_google_drive_file: "Create a Drive file",
  trash_google_drive_file: "Move a Drive file to the bin",
  delete_google_drive_file: "Delete Google Drive file",
  // Nextcloud (soloclef_assistant/nextcloudtools)
  search_nextcloud_files: "Search Nextcloud",
  read_nextcloud_file: "Read a Nextcloud file",
  create_nextcloud_file: "Create a Nextcloud file",
  trash_nextcloud_file: "Move a Nextcloud file to the bin",
  search_nextcloud_contacts: "Search your contacts",
  read_nextcloud_contact: "Read a contact",
  create_nextcloud_contact: "Add a contact",
  update_nextcloud_contact: "Change a contact",
  list_nextcloud_calendars: "List your calendars",
  list_nextcloud_events: "Read your calendar",
  search_nextcloud_events: "Search your calendar",
  read_nextcloud_event: "Read an event",
  create_nextcloud_event: "Add an event",
  update_nextcloud_event: "Change an event",
  delete_nextcloud_event: "Delete an event",
  search_nextcloud_notes: "Search your notes",
  read_nextcloud_note: "Read a note",
  create_nextcloud_note: "Write a note",
  update_nextcloud_note: "Change a note",
  // Misc
  get_connected_accounts: "Discover connected accounts",
  execute: "Run command",
  execute_code: "Run code",
  verify_artifact: "Verify document",
};

/** "create_automation" → "Create automation"; a tool the web has no words for → "Snake Case" in title case (an MCP tool). */
export function getToolDisplayName(name: string): string {
  const friendly = TOOL_DISPLAY_NAMES[name];
  if (friendly) return friendly;
  return name.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export const TOOL_DISPLAY_NAME_KEYS = Object.keys(TOOL_DISPLAY_NAMES);

/** The web's step icons (lucide names) as the app's icon roles; a key the app has no icon for falls back by category, then to the tool icon. */
const ACTIVITY_ICONS: Record<string, IconName> = {
  "badge-check": "checked",
  brain: "memory",
  calendar: "clock",
  clapperboard: "studio",
  "external-link": "openOutside",
  file: "document",
  "file-input": "download",
  "file-output": "document",
  "file-pen": "document",
  "file-plus": "document",
  "file-text": "document",
  "file-x": "delete",
  files: "layers",
  film: "studio",
  "folder-open": "folder",
  "folder-plus": "folder",
  "folder-search": "search",
  "folder-tree": "folder",
  "folder-x": "delete",
  image: "image",
  library: "notebooks",
  "list-todo": "checked",
  microphone: "studio",
  route: "automations",
  "scan-text": "search",
  "search-code": "search",
  search: "search",
  "square-code": "code",
  "square-terminal": "code",
  terminal: "code",
  tool: "tools",
  research: "search",
  artifact: "document",
  connector: "connector",
  action: "tools",
  workflow: "automations",
};

export function getActivityIcon(iconKey: string, category: string): IconName {
  return ACTIVITY_ICONS[iconKey] ?? ACTIVITY_ICONS[category] ?? "tools";
}

/** The web's SERVICE_LOGOS: the name the step's logo stands for, said in words here. */
const SERVICE_NAMES: Record<string, string> = {
  google_search: "Google Search",
  exa: "Exa",
  tavily: "Tavily",
  web: "Web",
  amazon: "Amazon",
  walmart: "Walmart",
  google_maps: "Google Maps",
  indeed: "Indeed",
  youtube: "YouTube",
  reddit: "Reddit",
  tiktok: "TikTok",
  instagram: "Instagram",
  google_drive: "Google Drive",
};

/** What a step was done with, when it names a service or a connected app. */
export function integrationWords(integration: { source: "native" | "connector" | "mcp"; key?: string; name?: string } | undefined): string | null {
  if (!integration) return null;
  if (integration.key && SERVICE_NAMES[integration.key]) return SERVICE_NAMES[integration.key];
  if (integration.name) return integration.name;
  if (integration.source === "mcp") return "Connected app";
  return null;
}

/** Tools with a card of their own (the web's TOOLS_BY_NAME, less the header-only ones). */
// Since 2026-12-02 only the Drive files keep a card (Open in Google Drive is a result, not a working): a
// sandbox run, memory, a verification and the like are steps in Summary only (the owner: "no need for all those
// workings and tools calls to show in chat area").
export const CARDED_TOOLS: ReadonlySet<string> = new Set(["create_google_drive_file", "delete_google_drive_file"]);

/**
 * Whether a tool call inside a steps segment also shows a card under the
 * steps. On the web a finished tool in the trace is its step line alone; its
 * card is drawn only while it waits for an approval. The phone follows that
 * for every tool but these, whose finished card gives what the step line
 * can't (plan §2.3 "Tool cards"): a sandbox run's output and Download, a
 * Drive file's Open in Google Drive, memory's warning, the verification's
 * findings, an add_sources call that read back as no card (its generic
 * card shows why; one that did is a body card, timeline.ts isBodyTool);
 * and an approval just decided,
 * until its tool answers. Every other tool (search, read, MCP tools…): the
 * step line only, as on the web.
 */
export function showsCardInTrace(part: { toolName: string; result?: unknown }): boolean {
  const r = part.result as { __interrupt__?: unknown; __decided__?: unknown } | null | undefined;
  if (r && typeof r === "object" && r.__interrupt__ === true) return !!r.__decided__;
  return CARDED_TOOLS.has(part.toolName) && part.result !== undefined;
}

/** Tools drawn as their step line only (the web's NullApprovalBody): a specialist's task, and the page readers whose citations show in the text. */
export const HEADER_ONLY_TOOLS: ReadonlySet<string> = new Set(["task", "link_preview", "multi_link_preview", "scrape_webpage"]);
