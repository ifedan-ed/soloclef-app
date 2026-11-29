// An answer's plain text with its Sources named (lib/render/answerPlain.ts):
// Copy and the Select text sheet. The passages' documents are asked of the
// server in one light call (GET /api/v1/chunks/sources, the website's
// features/markdown-copy/cited-sources-api.ts), filed under the account and
// the ids asked, so the sheet and a Copy of the same answer ask once.
//
// A copy that cannot name its sources still copies, as on the website: the
// numbers stay and an unnamed one says "Source title unavailable". So the
// lookup never waits for a connection (networkMode "always": offline it
// fails at once instead of pausing) and is never retried.
import { useQuery, type QueryClient } from "@tanstack/react-query";
import { useMemo } from "react";

import { calls } from "../../lib/api/instance";
import { accountKey } from "../../lib/api/queryKeys";
import { answerCitations, answerPlainText, citedSources, passagesToName, type AnswerCitations, type PassageName } from "../../lib/render/answerPlain";

/** At most this many passage ids a request: 100, the route's own bound (soloclef_api internal/citedsources, maxIDs). docs/limits.md, "Chat". */
export const CITED_PASSAGES_PER_REQUEST = 100;

/** A title read stays this long: 5 min (a document renamed meanwhile is named by its new title after). docs/limits.md, "Chat". */
export const CITED_PASSAGES_STALE_MS = 5 * 60_000;

type Names = ReadonlyMap<number, PassageName>;

const NO_NAMES: Names = new Map();

async function readNames(ids: readonly number[]): Promise<Names> {
  const names = new Map<number, PassageName>();
  for (let at = 0; at < ids.length; at += CITED_PASSAGES_PER_REQUEST) {
    const { sources } = await calls.citedPassages(ids.slice(at, at + CITED_PASSAGES_PER_REQUEST));
    for (const s of sources) names.set(s.chunk_id, { title: s.title, page: s.page ?? null });
  }
  return names;
}

const namesQuery = (accountId: string, ids: readonly number[]) => ({
  queryKey: accountKey(accountId, "cited-sources", ids.join(",")),
  queryFn: () => readNames(ids),
  staleTime: CITED_PASSAGES_STALE_MS,
  retry: false,
  networkMode: "always" as const,
  // Titles are the account's own and change on a rename: not kept between starts.
  meta: { noPersist: true },
});

function plainWith(citations: AnswerCitations, names: Names): string {
  return answerPlainText(citations, citedSources(citations, names));
}

/** The answer's plain text, its sources named; for Copy, at the press. */
export async function answerPlain(client: QueryClient, accountId: string | undefined, texts: readonly string[]): Promise<string> {
  const citations = answerCitations(texts);
  const ids = passagesToName(citations);
  if (ids.length === 0 || !accountId) return plainWith(citations, NO_NAMES);
  const names = await client.fetchQuery(namesQuery(accountId, ids)).catch(() => NO_NAMES);
  return plainWith(citations, names);
}

/** The same text for a screen: null while the sources' names are read (once, then from the cache). */
export function useAnswerPlain(accountId: string | undefined, texts: readonly string[]): string | null {
  const citations = useMemo(() => answerCitations(texts), [texts]);
  const ids = useMemo(() => passagesToName(citations), [citations]);
  const asks = ids.length > 0 && !!accountId;
  const names = useQuery({ ...namesQuery(accountId ?? "-", ids), enabled: asks });
  const settled = !asks || names.isSuccess || names.isError;
  const found = names.data;
  return useMemo(() => (settled ? plainWith(citations, found ?? NO_NAMES) : null), [settled, citations, found]);
}
