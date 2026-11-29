// What the settings screens read, as React Query hooks keyed by the account
// (lib/api/queryKeys.ts), so signing in as someone else never shows the last
// account's links or connectors. Anything secret is never saved to the phone
// (meta.noPersist: MCP headers, model keys). Writes invalidate the keys they
// change (useInvalidateSettings).
import { useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query";

import { accountKey } from "../../lib/api/queryKeys";
import { useAccountScope } from "./account";
import { settingsApi } from "./api";

const NO_PERSIST = { noPersist: true } as const;

/** The key of one of this account's settings reads. */
export function useSettingsKey() {
  const { accountId } = useAccountScope();
  return (...rest: (string | number)[]): QueryKey => accountKey(accountId ?? "-", ...rest);
}

/** Refetch what a write changed: every read under `rest`. */
export function useInvalidateSettings() {
  const client = useQueryClient();
  const key = useSettingsKey();
  return (...rest: (string | number)[]) => client.invalidateQueries({ queryKey: key(...rest) });
}

type Extra = { enabled?: boolean; staleTime?: number; noPersist?: boolean; refetchInterval?: number | false };

/** One of the account's reads, waiting for the account to be known. */
function useAccountRead<T>(rest: (string | number)[], fn: () => Promise<T>, extra: Extra = {}) {
  const { accountId } = useAccountScope();
  const key = useSettingsKey();
  return useQuery({
    queryKey: key(...rest),
    queryFn: fn,
    enabled: !!accountId && extra.enabled !== false,
    staleTime: extra.staleTime,
    refetchInterval: extra.refetchInterval,
    meta: extra.noPersist ? NO_PERSIST : undefined,
  });
}

// The account's settings (instructions, citations, API access)
export const useAccountSettings = () => useAccountRead(["settings"], settingsApi.settings, { staleTime: 60_000 });

// Models
export const useSetupStatus = () => useAccountRead(["llm-setup"], settingsApi.setupStatus, { staleTime: 60_000 });
export const useConnections = () => useAccountRead(["model-connections"], settingsApi.connections, { staleTime: 5 * 60_000, noPersist: true });
export const useChatModel = () => useAccountRead(["chat-model"], settingsApi.chatModel, { staleTime: 60_000 });
export const useModelRoles = () => useAccountRead(["model-roles"], settingsApi.modelRoles, { staleTime: 5 * 60_000 });
export const useQuickModel = () => useAccountRead(["quick-model"], settingsApi.quickModel, { staleTime: 5 * 60_000 });
export const useStudioModel = () => useAccountRead(["studio-model"], settingsApi.studioModel, { staleTime: 5 * 60_000 });

// The activity log
export const useLogs = (filters: { level?: string; status?: string; source?: string }) =>
  useAccountRead(["logs", JSON.stringify(filters)], () => settingsApi.logs(filters), { staleTime: 3 * 60_000 });
export const useLogSummary = () => useAccountRead(["logs-summary"], () => settingsApi.logSummary(), { staleTime: 60_000 });

// Public links (Studio outputs only): every link is the account's own, so the list is always theirs to see.
export const usePublicLinks = () => useAccountRead(["snapshots"], settingsApi.snapshots, { staleTime: 60_000 });

// Connectors
// The connectors carry their config (addresses, settings): never saved on the phone, as the chat's and the automations' reads of the same list.
export const useConnectors = () => useAccountRead(["connectors"], settingsApi.connectors, { staleTime: 30_000, noPersist: true });
export const useDriveConnection = () => useAccountRead(["google-drive"], settingsApi.driveConnection, { staleTime: 30_000 });
export const useNextcloudConnection = () => useAccountRead(["nextcloud"], settingsApi.nextcloudConnection, { staleTime: 30_000 });
// Exa, Tavily and Browserbase: masks only, never a key.
export const useWebKeys = () => useAccountRead(["web-keys"], settingsApi.webKeys, { staleTime: 30_000 });
export const useEmailAccounts = () => useAccountRead(["email-accounts"], settingsApi.emailAccounts, { staleTime: 30_000 });
export const useJmapAccounts = () => useAccountRead(["jmap-accounts"], settingsApi.jmapAccounts, { staleTime: 30_000 });
export const useMicrosoftMail = () => useAccountRead(["microsoft-mail"], settingsApi.microsoftMail, { staleTime: 5 * 60_000 });
export const useMcpServers = () => useAccountRead(["mcp-servers"], settingsApi.mcpServers, { staleTime: 30_000, noPersist: true });
export const useMcpPolicy = () => useAccountRead(["mcp-policy"], settingsApi.mcpPolicy, { staleTime: 5 * 60_000 });
/**
 * An MCP server's connection config (who added it, whether its key was last
 * refused), which only the connectors list carries: the MCP routes show the
 * server's settings alone. `undefined` until the list has come.
 */
export function useMcpConnectionConfig(serverId: number): unknown {
  const connectors = useConnectors();
  return connectors.data?.find((c) => c.id === serverId)?.config;
}

// Agent permissions
// Not "agent-tools": that key is the chat's own list (GET /api/v1/agent/tools, features/chat/chatQueries.ts),
// another route with another shape; sharing it drew one screen's answer in the other.
export const useAgentTools = () => useAccountRead(["agent-permission-tools"], settingsApi.agentTools, { staleTime: 60_000 });

// Administrators
export const useModelProviders = (enabled: boolean) => useAccountRead(["model-providers"], settingsApi.modelProviders, { enabled, staleTime: 60 * 60_000 });
