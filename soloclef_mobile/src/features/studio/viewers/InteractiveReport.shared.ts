// What both the WebView (InteractiveReport.tsx) and the browser build's
// iframe (InteractiveReport.web.tsx) show: the report's document built as
// the web builds it, media links resolved and the contents bridge appended.
import { useEffect, useState } from "react";

import type { ArtifactFile } from "../../../lib/studio/manifest";
import { mediaLinksFor } from "../../../lib/studio/mediaLinks";
import { REPORT_BRIDGE_SCRIPT } from "../../../lib/studio/report/bridge";
import { applyMediaLinks, buildHtmlArtifactDocument, findMediaRefs, HTML_MAX_VIEWER_BYTES, mediaOrigins } from "../../../lib/studio/report/html";
import { useStudioAccess } from "../studioAccess";
import { readArtifactText } from "../useArtifactContent";

export type Loaded = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; html: string };

export function useReportDocument(artifactId: number, generation: number, file: ArtifactFile): Loaded {
  const [state, setState] = useState<Loaded & { key?: string }>({ status: "loading" });
  const access = useStudioAccess();
  // One document per file of one generation: a manifest read again (its study state, a resync) reloads nothing.
  const key = `${artifactId}:${generation}:${file.file_id}`;
  useEffect(() => {
    const controller = new AbortController();
    // Until this document is built the state is another key's, which reads as "loading" below.
    (async () => {
      const fragment = await readArtifactText(artifactId, file, HTML_MAX_VIEWER_BYTES, controller.signal, access);
      const refs = findMediaRefs(fragment);
      let links = new Map<string, string>();
      // Through a public link there is no session to sign media links with: the players say the recording is unavailable.
      if (refs.length && !access.public) {
        try {
          links = await mediaLinksFor(refs);
        } catch {
          // Offline: the report opens, its players say the recording is unavailable.
        }
      }
      if (controller.signal.aborted) return;
      setState({ status: "ready", html: buildHtmlArtifactDocument(applyMediaLinks(fragment, links), { mediaSources: mediaOrigins(links), bridgeScript: REPORT_BRIDGE_SCRIPT }), key });
    })().catch((e: unknown) => {
      if (!controller.signal.aborted) setState({ status: "error", message: e instanceof Error ? e.message : "Couldn't open this report.", key });
    });
    return () => controller.abort();
    // The file is read by its key: a new object for the same file reloads nothing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return state.key === key ? state : { status: "loading" };
}
