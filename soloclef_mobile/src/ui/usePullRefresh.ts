// Pull to refresh: the spinner shows for a person's pull only, never for the
// refreshes the app makes by itself (a screen opening on its saved list and
// reading it again, the 60 s resync, a poll). Tied to those (a query's
// `isRefetching`), the iPhone drew the spinner above the Notebooks list,
// pushing the list down, for as long as a cold start's first request took
// (store build 3, 2026-10-10), as PedsHub's iPhone did before the same fix
// (quiz repo, mobile/src/lib/pullRefresh.ts). Those refreshes stay quiet: the
// saved list shows at once and is replaced when the answer comes.
import { useCallback, useState } from "react";

/** `refresh` returns what it waits for (a refetch's promise); the spinner stays until it settles. */
export function usePullRefresh(refresh: (() => unknown) | undefined): { refreshing: boolean; onRefresh: () => void } {
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = useCallback(() => {
    if (!refresh) return;
    setRefreshing(true);
    Promise.resolve()
      .then(refresh)
      .catch(() => {
        // The screen shows its own error.
      })
      .finally(() => setRefreshing(false));
  }, [refresh]);
  return { refreshing, onRefresh };
}
