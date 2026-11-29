// The saved cache at launch, checked before anything is drawn from it
// (docs/data.md, "The saved cache"): each saved query is held to its key's
// contract (lib/cache/savedContract.ts) and one that fails is left out of
// the restore, so its screen asks the server instead of drawing what was
// saved; the failure is reported once (lib/errors/contractReports.ts). What
// passes is restored as it was: offline data is kept whenever it can be read.
//
// Writing goes through the same list: only a query whose key has a contract
// is saved (`savable`), so nothing is ever kept that could not be checked
// back. A query without one is simply read from the server at launch.
import type { PersistedClient } from "@tanstack/react-query-persist-client";
import type { Query } from "@tanstack/react-query";

import { tell } from "../api/answers";
import { ContractError } from "../api/errors";
import { contractFor, type SavedContract } from "./savedContract";

/** The persisted client as this app writes it: TanStack's, plus the build that wrote it (lib/storage/cacheStorage.ts). */
export type StampedClient = PersistedClient & { writtenBy?: string };

/** The build's id for `thisBuildOnly` data: the running update's id, or the build's own version when no update runs. */
export type BuildId = string;

/** Why each dropped entry went, for the tests and the report. */
export type Dropped = { queryHash: string; reason: "contract" | "no contract" | "other build"; error?: ContractError };

/**
 * The persisted client with every query that cannot be shown taken out.
 * `report` hears each contract failure (answers.ts `tell`, by default).
 */
export function checkRestored(
  client: StampedClient,
  contracts: readonly SavedContract[],
  build: BuildId,
  report: (error: ContractError) => void = tell,
): { client: StampedClient; dropped: Dropped[] } {
  const dropped: Dropped[] = [];
  const queries = client.clientState.queries.filter((query) => {
    const contract = contractFor(contracts, query.queryKey);
    if (!contract) {
      // Saved by a build that kept this key; this one does not (or never named it): read from the server.
      dropped.push({ queryHash: query.queryHash, reason: "no contract" });
      return false;
    }
    if (contract.thisBuildOnly && client.writtenBy !== build) {
      dropped.push({ queryHash: query.queryHash, reason: "other build" });
      return false;
    }
    // Only finished reads are saved (src/app/_layout.tsx); anything else has no data to check and is left out.
    if (query.state.status !== "success") {
      dropped.push({ queryHash: query.queryHash, reason: "no contract" });
      return false;
    }
    const failure = contract.check(query.state.data);
    if (!failure) return true;
    const error = new ContractError(contract.source, failure.at, failure.expected, failure.got, "saved");
    report(error);
    dropped.push({ queryHash: query.queryHash, reason: "contract", error });
    return false;
  });
  return { client: { ...client, clientState: { ...client.clientState, queries } }, dropped };
}

/** Whether a query may be written to the saved cache: finished, not secret (noPersist), and with a contract to check it back. */
export function savable(contracts: readonly SavedContract[], query: Pick<Query, "queryKey" | "state" | "meta">): boolean {
  return query.state.status === "success" && !query.meta?.noPersist && contractFor(contracts, query.queryKey) !== undefined;
}
