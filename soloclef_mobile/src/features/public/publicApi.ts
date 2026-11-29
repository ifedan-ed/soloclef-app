// What a public link reads, signed out (plan §2.8, "Public pages when signed
// out"): one shared Studio output (GET /api/v1/public/{token}). Chats and
// notebooks cannot be shared. The link is the only key: the read sends no
// session, no cookie and no referrer, as the website's own
// (features/public-sharing). The schema is the web's
// (contracts/types/public-chat.types.ts), checked against it in
// tests/web/public.test.ts.
import { z } from "zod";

import { serverUrl } from "../../lib/api/server";
import { artifactFileSchema } from "../../lib/studio/manifest";

/** A failed read of a public link, with the status the page explains (410 expired, 404 gone). */
export class PublicLinkError extends Error {
  constructor(readonly status: number) {
    super(`Public link request failed (${status})`);
  }
}

/** Why a public link did not open, as the page tells it (the web's publicLinkFailure). */
export type PublicLinkFailure = "expired" | "gone" | "error";

export function publicLinkFailure(error: unknown): PublicLinkFailure {
  const status = typeof error === "object" && error !== null && "status" in error ? (error as { status?: unknown }).status : undefined;
  if (status === 410) return "expired";
  if (status === 404) return "gone";
  return "error";
}

/** The web's paths (features/public-sharing/lib/public-link-url.ts). */
export const publicLinkApiPath = (token: string) => `/api/v1/public/${encodeURIComponent(token)}`;
export const publicFilePath = (token: string, artifactId: number) => `/api/v1/public/${encodeURIComponent(token)}/artifacts/${artifactId}/content`;

export const publicSharedFileSchema = z.object({ filename: z.string(), mime_type: z.string(), size_bytes: z.number(), display: z.string() });
/** A shared output: its text as shared, its main file (`file`, as every server sends) and, from servers that send it, all its artifact's files at the link's own addresses (`files`), which its owner's viewer reads (a deck's PDF preview, a deck's or a quiz's JSON). */
export const publicSharedOutputSchema = z.object({
  title: z.string(),
  kind: z.string(),
  format: z.string(),
  markdown: z.string(),
  artifact_id: z.number(),
  file: publicSharedFileSchema.nullable(),
  generation: z.number().int().positive().optional(),
  files: z.array(artifactFileSchema).optional(),
});
/**
 * The link's answer, as far as this app reads it: the output and when the
 * link expires. The server also sends `kind`, `thread` and an empty
 * `messages`, left from when a link could hold a chat; nothing here reads
 * them.
 */
export const publicLinkSchema = z.object({
  output: publicSharedOutputSchema,
  expires_at: z.string().nullable().optional(),
});
export type PublicLink = z.infer<typeof publicLinkSchema>;
export type PublicSharedOutput = z.infer<typeof publicSharedOutputSchema>;
export type PublicSharedFile = z.infer<typeof publicSharedFileSchema>;

/** A read without credentials: the link is the key, so no session or cookie goes with it. */
export async function readPublic<T>(path: string, schema: z.ZodType<T>, fetchImpl: typeof fetch = fetch): Promise<T> {
  const response = await fetchImpl(`${serverUrl()}${path}`, { credentials: "omit", cache: "no-store", referrerPolicy: "no-referrer", headers: { Accept: "application/json" } });
  if (!response.ok) throw new PublicLinkError(response.status);
  return schema.parse(await response.json());
}

export const publicApi = {
  output: (token: string) => readPublic(publicLinkApiPath(token), publicLinkSchema),
};

/** "Shared read-only · expires 2 October 2026" (the web's SharedNotice). */
export function sharedNotice(expiresAt: string | null | undefined, locale?: string): string {
  if (!expiresAt) return "Shared read-only";
  const date = new Date(expiresAt);
  if (Number.isNaN(date.getTime())) return "Shared read-only";
  return `Shared read-only · expires ${date.toLocaleDateString(locale, { year: "numeric", month: "long", day: "numeric" })}`;
}

/** The unavailable page's words (the web's publicSharing.*_title/_body). */
export const UNAVAILABLE: Record<PublicLinkFailure, { title: string; body: string }> = {
  expired: { title: "This link has expired", body: "The person who shared it set it to stop working. Ask them for a new link if you still need it." },
  gone: { title: "This link is no longer available", body: "It may have been revoked, or the address is not complete." },
  error: { title: "This page couldn't load", body: "Something went wrong on our side. Please try again in a moment." },
};
