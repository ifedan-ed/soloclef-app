// Agent permissions as the screen lists them (the web's
// features/agent-permissions/lib): every tool the chat can use, under the
// server's headings and in its order, each with whether it asks first.
import type { AgentTool } from "../api";

/** One heading of the screen and the tools under it. */
export type ToolGroup = { key: string; heading: string; tools: AgentTool[] };

/** A tool's identity: an app's tool is told apart from the chat's own of the same name by its connection. */
export function toolKey(tool: Pick<AgentTool, "tool" | "connector_id">): string {
  return `${tool.connector_id ?? "chat"}:${tool.tool}`;
}

/**
 * The server's flat list as sections, in its order: a heading appears where
 * its first tool does, so the order is decided in one place (the API's
 * catalogue). Two apps of one name stay two sections, one per connection.
 */
export function groupTools(tools: AgentTool[]): ToolGroup[] {
  const groups: ToolGroup[] = [];
  const byKey = new Map<string, ToolGroup>();
  for (const tool of tools) {
    const key = `${tool.connector_id ?? "chat"}:${tool.group}`;
    let group = byKey.get(key);
    if (!group) {
      group = { key, heading: tool.group, tools: [] };
      byKey.set(key, group);
      groups.push(group);
    }
    group.tools.push(tool);
  }
  return groups;
}

/** A tool's name as a person reads it: "search_google_drive" is "Search google drive" (the web's toolLabel). */
export function toolLabel(name: string): string {
  const words = name.split(/[_\-.:\s]+/).filter(Boolean);
  if (words.length === 0) return name;
  const sentence = words.join(" ").toLowerCase();
  return sentence.charAt(0).toUpperCase() + sentence.slice(1);
}
