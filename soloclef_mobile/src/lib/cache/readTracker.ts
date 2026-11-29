// Which cached reads a screen drew from when it fell over, so that its Try
// again (ui/ScreenError.tsx) asks the server for them afresh instead of
// drawing the same cached value into the same crash. Before, Try again only
// re-rendered: a screen that crashed on a saved answer crashed again on it,
// until the app was reinstalled (2026-11-13).
//
// How a screen's reads are known: every useQuery asks the query cache for
// its query on each render (QueryCache.build), so the cache notes when each
// was last asked for. When a screen throws, React unmounts it and shows its
// error boundary at once; the reads noted in the CRASH_READS_WINDOW_MS before
// the boundary appeared are that screen's (and of anything that rendered with
// it). A restore (hydrate) also builds queries, with their saved state: those
// are not reads and are not noted, so Try again never wipes the saved copies
// of screens that were not drawn.
//
// Recovering: a read no screen still shows (the crashed screen's own) is
// reset, its data dropped, so the screen asks the server when it comes back
// and shows its loading state, then the answer (or its error state, never a
// crash: lib/api/answers.ts). A read another screen still shows is read again
// in place: dropping it would blank that screen.
import {
  QueryCache,
  type DefaultError,
  type Query,
  type QueryClient,
  type QueryKey,
  type QueryOptions,
  type QueryState,
  type WithRequired,
} from "@tanstack/react-query";

/** Reads noted this long before the error screen appeared are the crashed screen's: 1 s. docs/limits.md, "Cache and offline". */
export const CRASH_READS_WINDOW_MS = 1000;

class ReadTrackingCache extends QueryCache {
  /** When each query (by hash) was last asked for by a render or a fetch. */
  readonly readAt = new Map<string, number>();
  /** The client this cache belongs to (every build is given it). */
  client: QueryClient | null = null;
  now: () => number = Date.now;

  override build<TQueryFnData = unknown, TError = DefaultError, TData = TQueryFnData, TQueryKey extends QueryKey = QueryKey>(
    client: QueryClient,
    options: WithRequired<QueryOptions<TQueryFnData, TError, TData, TQueryKey>, "queryKey">,
    state?: QueryState<TData, TError>,
  ): Query<TQueryFnData, TError, TData, TQueryKey> {
    const query = super.build(client, options, state);
    this.client = client;
    // A third argument is hydrate's saved state: a restore, not a read.
    if (state === undefined) this.readAt.set(query.queryHash, this.now());
    return query;
  }
}

function makeTracker() {
  const cache = new ReadTrackingCache();
  // A removed query's note goes with it (gc, sign-out's clear), so the map never outgrows the cache.
  cache.subscribe((event) => {
    if (event.type === "removed") cache.readAt.delete(event.query.queryHash);
  });
  return {
    /** The QueryClient's cache (src/app/_layout.tsx): an ordinary QueryCache that notes reads. */
    cache,
    /**
     * The queries asked for since the window before `crashedAt` (tests and
     * recover). No upper bound: a screen still on show reads its queries
     * again on every render after the crash, and those count (they are read
     * again in place, not dropped).
     */
    readBefore(crashedAt: number): Query[] {
      const from = crashedAt - CRASH_READS_WINDOW_MS;
      return cache.getAll().filter((query) => {
        const at = cache.readAt.get(query.queryHash);
        return at !== undefined && at >= from;
      });
    },
    /**
     * Try again's first step: what the crashed screen read is reset (nothing
     * shows it now) or read again (another screen shows it). Resolves once
     * the reads still shown have their fresh answer, so the screen comes back
     * to fresh data; a reset one is fetched by the screen itself when it mounts.
     */
    async recover(crashedAt: number): Promise<void> {
      const client = cache.client;
      if (!client) return;
      const reads = this.readBefore(crashedAt);
      const shown = reads.filter((q) => q.getObserversCount() > 0);
      const unshown = reads.filter((q) => q.getObserversCount() === 0);
      for (const query of unshown) query.reset();
      await Promise.all(shown.map((query) => client.refetchQueries({ queryKey: query.queryKey, exact: true }).catch(() => {})));
    },
  };
}

export const readTracker = makeTracker();
export type ReadTracker = ReturnType<typeof makeTracker>;
/** A fresh tracker, for tests that need their own cache. */
export const newReadTracker = makeTracker;
