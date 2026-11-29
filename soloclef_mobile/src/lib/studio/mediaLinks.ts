// Signed media links (plan §5): the audio and video players, the lock screen,
// AirPlay and picture-in-picture play from a plain URL that carries no auth
// header, so the backend issues short-lived signed links (12 hours, up to 24
// in one request: app/artifacts/media_links). A link is kept until shortly
// before it expires and asked for again after that; sign-out forgets them.
import { api, backend } from "../api/instance";
import { onSignOut } from "../../features/auth/signOutSteps";
import { MAX_MEDIA_REFS, type MediaRef, mediaKey } from "./report/html";

type Link = { url: string; expiresAt: number };

const links = new Map<string, Link>();

/** A link with under 5 minutes left is not reused: a player that starts on it would stop when it expired. docs/limits.md, "Studio". */
export const MEDIA_LINK_RENEW_MS = 5 * 60_000;

/** Signed, absolute links for the files named, keyed "artifactId:fileId"; files the server leaves out (not media, gone) are missing. */
export async function mediaLinksFor(refs: readonly MediaRef[], now = Date.now()): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const wanted: MediaRef[] = [];
  for (const ref of refs) {
    const kept = links.get(mediaKey(ref));
    if (kept && kept.expiresAt - now > MEDIA_LINK_RENEW_MS) out.set(mediaKey(ref), kept.url);
    else wanted.push(ref);
  }
  for (let i = 0; i < wanted.length; i += MAX_MEDIA_REFS) {
    const batch = wanted.slice(i, i + MAX_MEDIA_REFS);
    const answer = await backend.post("/api/v1/artifacts/media-links", {}, { files: batch.map((ref) => ({ artifact_id: ref.artifactId, file_id: ref.fileId })) });
    for (const link of answer.links) {
      const url = api.url(link.url);
      const key = mediaKey({ artifactId: link.artifact_id, fileId: link.file_id });
      links.set(key, { url, expiresAt: Date.parse(link.expires_at) || now + MEDIA_LINK_RENEW_MS * 2 });
      out.set(key, url);
    }
  }
  return out;
}

/** One file's signed link, or null when the server gives none. */
export async function mediaLinkFor(ref: MediaRef): Promise<string | null> {
  return (await mediaLinksFor([ref])).get(mediaKey(ref)) ?? null;
}

export function forgetMediaLinks(): void {
  links.clear();
}

onSignOut("cache", forgetMediaLinks);
