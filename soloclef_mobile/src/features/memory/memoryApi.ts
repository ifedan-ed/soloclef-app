// What Soloclef remembers about you (plan §2.4): the account's memory
// (GET/PUT /api/v1/users/me/memory, POST …/reset), one Markdown document the
// chat's memory tool keeps and the website's editor panel edits. Reads and
// writes are one request each, never queued (plan §3.3: memory is not in the
// outbox's list); the server's answer carries the document and its limits,
// and a save it refuses (400) carries its sentence.
import { backend } from "../../lib/api/instance";
import { accountKey } from "../../lib/api/queryKeys";
import type { Schemas } from "../../lib/api/typed";

export type Memory = Schemas["MemoryRead"];
export type MemoryLimits = Schemas["MemoryLimits"];

export const MEMORY_PATH = "/api/v1/users/me/memory";
export const MEMORY_RESET_PATH = "/api/v1/users/me/memory/reset";

export function memoryQueryKey(accountId: string) {
  return accountKey(accountId, "memory");
}

export function readMemory(): Promise<Memory> {
  return backend.get(MEMORY_PATH);
}

export function saveMemory(memoryMd: string): Promise<Memory> {
  return backend.put(MEMORY_PATH, {}, { memory_md: memoryMd });
}

/** Reset: the server clears the memory (and keeps what its rules keep); the answer is the memory after. */
export function resetMemory(): Promise<Memory> {
  return backend.post(MEMORY_RESET_PATH, {});
}

/** How full the memory is: fine, near the soft limit, or over the hard one (the website's getMemoryLimitState levels). */
export type MemoryLevel = "ok" | "warning" | "error";

export type MemoryLimitState = { level: MemoryLevel; label: string; overLimit: boolean };

const count = (n: number) => n.toLocaleString("en-US");

/**
 * The line under the title: the length against the server's limits (soft:
 * a warning; hard: the save is refused, and Save is off here). The limits
 * are the server's (`MemoryRead.limits`: 18,000 and 25,000 characters
 * today); without them, the length alone.
 */
export function memoryLimitState(length: number, limits: MemoryLimits | null | undefined): MemoryLimitState {
  if (!limits) return { level: "ok", label: `${count(length)} characters`, overLimit: false };
  const overLimit = length > limits.hard;
  const near = length > limits.soft;
  const level: MemoryLevel = overLimit ? "error" : near ? "warning" : "ok";
  const suffix = overLimit ? " · over the limit: shorten it to save" : near ? " · near the limit" : "";
  return { level, label: `${count(length)} of ${count(limits.hard)} characters${suffix}`, overLimit };
}

/** What the memory is called on its page. */
export const MEMORY_TITLE = "Memory";
