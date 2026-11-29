// The signed-in account (GET /users/me), the root of every query key.
//
// Everything a person has is their account's own: the server takes the
// account from the session, and no path, query or body names whose a row is
// (the server has no workspaces, members or roles). So there is no "open
// workspace" to wait for and nothing to ask permission about: what a screen
// shows, its owner may do, and the server still has the last word.
import { useQuery } from "@tanstack/react-query";

import { calls } from "../../lib/api/instance";
import { ME_KEY } from "../../lib/api/queryKeys";

export function useMe() {
  return useQuery({ queryKey: ME_KEY, queryFn: calls.me, staleTime: 5 * 60_000 });
}

/** The account every screen works in: its id files the screen's queries (lib/api/queryKeys.ts). */
export function useAccountScope() {
  const me = useMe();
  return {
    accountId: me.data?.id,
    loading: me.isPending,
    error: me.error ?? null,
    refetch: () => void me.refetch(),
  };
}
