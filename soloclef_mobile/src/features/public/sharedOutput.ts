// A shared Studio output as the Studio's viewers take it (the web's
// features/public-sharing/model/shared-output.ts): the manifest the owner's
// viewer for its kind reads, built from the link's copy.
import type { ArtifactManifest } from "../../lib/studio/manifest";
import { publicFilePath, type PublicSharedOutput } from "./publicApi";

/**
 * The shared output as the Studio's viewers take it: its text as shared and
 * its artifact's files at the link's own addresses, or, from a server that
 * sends only the main file, that file at the link's main-file address.
 */
export function sharedOutputManifest(token: string, output: PublicSharedOutput): ArtifactManifest {
  const file = output.file;
  const files = output.files?.length
    ? output.files
    : file
      ? [{ file_id: 0, role: "primary" as const, filename: file.filename, mime_type: file.mime_type, size_bytes: file.size_bytes, content_url: publicFilePath(token, output.artifact_id) }]
      : [];
  return {
    artifact_id: output.artifact_id,
    document_id: 0,
    title: output.title,
    format: output.format,
    generation: output.generation ?? 1,
    markdown_representation: output.markdown,
    files,
    updated_at: null,
  };
}
