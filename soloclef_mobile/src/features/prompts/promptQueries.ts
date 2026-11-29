// Saved prompts (app/routes/prompts_routes.py): the person's own, for / in
// the composer. Listed under the account; a change invalidates the list.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { backend } from "../../lib/api/instance";
import { accountKey } from "../../lib/api/queryKeys";
import type { Schemas } from "../../lib/api/typed";

export type Prompt = Schemas["PromptRead"];
export type PromptBody = Schemas["PromptCreate"];

export const promptsKey = (accountId: string) => accountKey(accountId, "prompts");

export function usePrompts(accountId: string | undefined) {
  return useQuery({ queryKey: promptsKey(accountId ?? "-"), queryFn: () => backend.get("/api/v1/prompts"), enabled: !!accountId });
}

export function usePromptMutations(accountId: string | undefined) {
  const queryClient = useQueryClient();
  const done = () => queryClient.invalidateQueries({ queryKey: promptsKey(accountId ?? "-") });
  const create = useMutation({ mutationFn: (body: PromptBody) => backend.post("/api/v1/prompts", {}, body), onSuccess: done });
  const update = useMutation({
    mutationFn: ({ id, ...body }: { id: number } & Schemas["PromptUpdate"]) => backend.put("/api/v1/prompts/{prompt_id}", { prompt_id: id }, body),
    onSuccess: done,
  });
  const remove = useMutation({ mutationFn: (id: number) => backend.delete("/api/v1/prompts/{prompt_id}", { prompt_id: id }), onSuccess: done });
  return { create, update, remove };
}
