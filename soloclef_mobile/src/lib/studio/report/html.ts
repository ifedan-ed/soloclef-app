// The document an interactive report is shown in, with its security policy,
// and the media placeholders inside it resolved to signed links: the web's
// html-artifact-document.ts and html-media-links.ts. The report is passed
// to the WebView as a string with no base URL, so it has no origin, no
// cookies and no token; the policy refuses every network request except
// media from the origins the signed links point at, and fonts.
import { z } from "zod";

/** An HTML report is read only up to 15 MB, as on the web. docs/limits.md, "Studio". */
export const HTML_MAX_VIEWER_BYTES = 15 * 1024 * 1024;

/** The frame's policy: media only from the origins of the signed links, nothing else from the network. */
export function htmlArtifactContentSecurityPolicy(mediaSources: readonly string[] = []): string {
  return [
    "default-src 'none'",
    "script-src 'unsafe-inline'",
    "style-src 'unsafe-inline' https://fonts.googleapis.com",
    "font-src https://fonts.gstatic.com",
    "img-src data:",
    ...(mediaSources.length ? [`media-src ${mediaSources.join(" ")}`] : []),
    "connect-src 'none'",
    "form-action 'none'",
    "base-uri 'none'",
    "object-src 'none'",
    "frame-src 'none'",
    // The web's policy also says navigate-to 'none', which no engine supports (Chrome logs it as an
    // error); here navigation is refused by the WebView itself (onShouldStartLoadWithRequest) and by
    // the browser build's sandbox (no allow-top-navigation).
  ].join("; ");
}

export function buildHtmlArtifactDocument(fragment: string, { mediaSources = [], bridgeScript }: { mediaSources?: readonly string[]; bridgeScript?: string } = {}): string {
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="${htmlArtifactContentSecurityPolicy(mediaSources)}">
</head>
<body>
${fragment}${bridgeScript ? `\n<script>${bridgeScript}</script>` : ""}
</body>
</html>`;
}

export interface MediaRef {
  artifactId: number;
  fileId: number;
}

const PLACEHOLDER = /<(audio|video)\b([^>]*?)\sdata-soloclef-media="(\d+):(\d+)"([^>]*)>/g;
/** At most 24 media files get links in one request (the server's). docs/limits.md, "Mirrored from the server". */
export const MAX_MEDIA_REFS = 24;

export function mediaKey(ref: MediaRef): string {
  return `${ref.artifactId}:${ref.fileId}`;
}

/** The `<audio|video data-soloclef-media="artifactId:fileId">` placeholders, each once. */
export function findMediaRefs(fragment: string): MediaRef[] {
  const seen = new Map<string, MediaRef>();
  for (const match of fragment.matchAll(PLACEHOLDER)) {
    const ref = { artifactId: Number(match[3]), fileId: Number(match[4]) };
    if (!seen.has(mediaKey(ref))) seen.set(mediaKey(ref), ref);
  }
  return [...seen.values()].slice(0, MAX_MEDIA_REFS);
}

function escapeAttribute(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");
}

/** Give each placeholder its link; an existing `src` is never overwritten. */
export function applyMediaLinks(fragment: string, links: ReadonlyMap<string, string>): string {
  return fragment.replace(PLACEHOLDER, (whole, tag: string, before: string, artifactId: string, fileId: string, after: string) => {
    const url = links.get(`${artifactId}:${fileId}`);
    if (!url || /\ssrc=/i.test(`${before} ${after}`)) return whole;
    return `<${tag}${before} data-soloclef-media="${artifactId}:${fileId}" src="${escapeAttribute(url)}"${after}>`;
  });
}

/** The origins the policy must allow media from: exactly those of the links. */
export function mediaOrigins(links: ReadonlyMap<string, string>): string[] {
  const origins = new Set<string>();
  for (const url of links.values()) {
    try {
      origins.add(new URL(url).origin);
    } catch {
      // A relative or malformed URL is never written into the policy.
    }
  }
  return [...origins];
}

/** A URL the WebView may open outside (a link in a report goes to the browser, never inside the report). */
export const outsideLinkSchema = z.string().url().refine((u) => /^https?:\/\//i.test(u), "http(s) only");
