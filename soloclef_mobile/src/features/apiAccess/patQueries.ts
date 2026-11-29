// Personal access tokens (soloclef_api/internal/accesstokens):
// listed, made and deleted. Never saved on the phone (noPersist): a token's
// prefix is all the list shows, and the token itself is shown once, in the
// sheet that made it.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { backend } from "../../lib/api/instance";
import { accountKey } from "../../lib/api/queryKeys";
import type { Schemas } from "../../lib/api/typed";

export type Pat = Schemas["PATRead"];
export type CreatedPat = Schemas["PATCreated"];

export const patsKey = (accountId: string) => accountKey(accountId, "pats");

export function usePats(accountId: string | undefined) {
  return useQuery({ queryKey: patsKey(accountId ?? "-"), queryFn: () => backend.get("/api/v1/pats"), enabled: !!accountId, meta: { noPersist: true } });
}

export function usePatMutations(accountId: string | undefined) {
  const queryClient = useQueryClient();
  const done = () => queryClient.invalidateQueries({ queryKey: patsKey(accountId ?? "-") });
  const create = useMutation({ mutationFn: (body: Schemas["PATCreate"]) => backend.post("/api/v1/pats", {}, body), onSuccess: done });
  const remove = useMutation({ mutationFn: (id: number) => backend.delete("/api/v1/pats/{pat_id}", { pat_id: id }), onSuccess: done });
  return { create, remove };
}

/** Whether a token has run out (the web's rule: at or past its expiry). */
export function patExpired(pat: Pick<Pat, "expires_at">, now = Date.now()): boolean {
  if (!pat.expires_at) return false;
  const at = new Date(pat.expires_at).getTime();
  return Number.isFinite(at) && at <= now;
}
