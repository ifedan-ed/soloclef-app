// The account's notebooks (the home's own list and key), for the pickers.
import { useQuery } from "@tanstack/react-query";

import { calls } from "../../lib/api/instance";
import { accountKey } from "../../lib/api/queryKeys";

export function useNotebooks(accountId: string | undefined) {
  return useQuery({
    queryKey: accountKey(accountId ?? "-", "notebooks"),
    queryFn: () => calls.notebooks(),
    enabled: !!accountId,
  });
}
