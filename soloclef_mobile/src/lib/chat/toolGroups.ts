// The Tools sheet (the web's ComposerToolsMenu): the agent's tools with
// their switches, grouped as the web groups them, chosen once and kept. A
// switched-off tool is left out of this phone's messages (`disabled_tools`);
// the assistant decides which of the rest a question needs.
//
// GET /api/v1/agent/tools is the account's own list: the chat's own tools
// this deployment and account have, then each thing the account connected
// (its mailboxes, Google Drive, Nextcloud, each MCP server), every one a
// tool its turns are offered, in a notebook's chat too. A connection's tools
// carry its name (`group`) and kind (`connector`), so each connection is one
// group with one switch, and nothing here needs to know which connectors the
// account has: the server listed the connection, so it is connected. The web
// groups the same way (soloclef_web/features/composer-tools/tool-menu-groups.ts,
// whose OWN_TOOL_GROUPS this list copies).

/** The chat's own tools, in the menu's order (the Go assembly's ownTools list). */
export const OWN_TOOL_GROUPS: readonly { label: string; tools: readonly string[] }[] = [
  { label: "Your sources", tools: ["search_knowledge_base", "add_sources"] },
  { label: "Web", tools: ["exa_web_search", "tavily_web_search", "web_crawl", "browse_page"] },
  { label: "Research papers", tools: ["pubmed_search", "arxiv_search", "preprint_search"] },
  { label: "Assistant", tools: ["update_memory", "draw_figure", "create_automation"] },
];

/** A group of the sheet; `connector` is set for a connection's (its kind, for the icon and the one switch). */
export type ToolGroup = { key: string; label: string; tools: string[]; connector: string | null };

/** The chat's own groups, then one per connection in the server's order, then the own tools no group names ("Other"). */
export function groupTools(tools: readonly { name: string; group?: string; connector?: string }[]): ToolGroup[] {
  const own = tools.filter((t) => !t.group).map((t) => t.name);
  const names = new Set(own);
  const placed = new Set<string>();
  const out: ToolGroup[] = [];
  for (const g of OWN_TOOL_GROUPS) {
    const matched = g.tools.filter((n) => names.has(n));
    matched.forEach((n) => placed.add(n));
    if (matched.length) out.push({ key: `own:${g.label}`, label: g.label, tools: matched, connector: null });
  }
  // Two connections of one kind can share a name, so a group is both.
  const byKey = new Map<string, ToolGroup>();
  for (const t of tools) {
    if (!t.group) continue;
    const key = `${t.connector ?? ""}:${t.group}`;
    let group = byKey.get(key);
    if (!group) {
      group = { key, label: t.group, tools: [], connector: t.connector ?? "" };
      byKey.set(key, group);
      out.push(group);
    }
    group.tools.push(t.name);
  }
  const other = own.filter((n) => !placed.has(n));
  return [...out, ...(other.length ? [{ key: "own:Other", label: "Other", tools: other, connector: null }] : [])];
}
