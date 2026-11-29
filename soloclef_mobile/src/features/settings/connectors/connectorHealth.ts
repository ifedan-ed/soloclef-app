// A "Your connectors" row's health, as the web derives it
// (the website's components/assistant-ui/connector-popup/hooks/use-connector-rows.ts):
// from the status inbox's connector_indexing items, the latest per
// connector (by when it was last updated), syncing > failed > ok across the
// row's connections, a failure's message kept. The Inbox reads the same
// items (features/inbox/inboxQueries.ts), so the row follows a sync started
// on the website or by the schedule.
import type { InboxItem } from "../../../lib/api/models";

export type ConnectorHealth = "syncing" | "failed" | "ok";

type Status = { status?: string; error?: string; at: string };

/** The latest indexing status of each connector the status inbox speaks of. */
export function indexingStatusByConnector(items: readonly InboxItem[]): Map<number, Status> {
  const map = new Map<number, Status>();
  for (const item of items) {
    if (item.type !== "connector_indexing") continue;
    const meta = (item.metadata ?? {}) as { connector_id?: unknown; status?: unknown; error_message?: unknown };
    if (typeof meta.connector_id !== "number") continue;
    const at = item.updated_at ?? item.created_at;
    const before = map.get(meta.connector_id);
    if (!before || at > before.at) map.set(meta.connector_id, { status: typeof meta.status === "string" ? meta.status : undefined, error: typeof meta.error_message === "string" ? meta.error_message : undefined, at });
  }
  return map;
}

/** One row's health over its connections: syncing if any is, else failed if any failed, else ok. */
export function connectorHealth(connectorIds: readonly number[], statuses: ReadonlyMap<number, Status>): { health: ConnectorHealth; errorMessage?: string } {
  if (connectorIds.some((id) => statuses.get(id)?.status === "in_progress")) return { health: "syncing" };
  const failed = connectorIds.map((id) => statuses.get(id)).find((s) => s?.status === "failed");
  return failed ? { health: "failed", errorMessage: failed.error } : { health: "ok" };
}
