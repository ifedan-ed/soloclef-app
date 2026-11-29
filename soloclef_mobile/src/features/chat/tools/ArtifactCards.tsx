// Cards for what the agent made (plan §2.3 "Tool cards: image, sandbox
// download, artifacts, older podcast and video"): a generated image drawn
// from its artifact (the web's generate-image.tsx), tap to see it full
// screen with Share; a saved artifact with Download (save-artifact.tsx); a
// video being made (deliverable-job.tsx), played when ready; an older
// podcast or video presentation (their MP4 or audio if one exists, else
// Open on the website).
import { Image } from "expo-image";
import { VideoView, useVideoPlayer } from "expo-video";
import * as WebBrowser from "expo-web-browser";
import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";

import { api } from "../../../lib/api/instance";
import { downloadToCache } from "../../../lib/files/download";
import type { ToolCallPart } from "../../../lib/chat/parts";
import { Button } from "../../../ui/Button";
import { sheets } from "../../../ui/sheets/sheetQueue";
import { Text } from "../../../ui/Text";
import { makeStyles } from "../../../ui/theme/ThemeProvider";
import { radius, space } from "../../../ui/theme/tokens";
import { useToast } from "../../../ui/Toast";
import { openSheet } from "../../sheets/catalog";
import { useAccountScope } from "../../settings/account";
import { useArtifactManifest, useDeliverableJob, type ArtifactManifest } from "../chatQueries";
import type { CardStatus } from "./SmallCards";
import { CardButtons, CardDivider, CardFrame, CardHead } from "./CardFrame";

/** Where an artifact is downloaded from (the web's artifactDownloadPath). */
export const artifactDownloadPath = (artifactId: number) => `/api/v1/artifacts/${artifactId}/download`;

const primaryOf = (m: ArtifactManifest | undefined) => m?.files.find((f) => f.role === "primary");

function useScope() {
  const { accountId } = useAccountScope();
  return { accountId };
}

/** A generated image: its artifact's primary file, with the session's headers; a tap opens it full screen with Share. */
export function ImageCard({ part, status }: { part: ToolCallPart; status: CardStatus }) {
  const st = useStyles();
  const scope = useScope();
  const r = (part.result ?? {}) as { artifact_id?: number; alt?: string; prompt?: string; error?: string; title?: string };
  const prompt = typeof part.args.prompt === "string" ? part.args.prompt : "";
  const artifactId = typeof r.artifact_id === "number" ? r.artifact_id : null;
  const manifest = useArtifactManifest(scope, status === "completed" ? artifactId : null);
  const [headers, setHeaders] = useState<Record<string, string> | null>(null);
  const [aspect, setAspect] = useState(1);
  useEffect(() => {
    let live = true;
    api.authHeaders().then((h) => live && setHeaders(h)).catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  if (status === "running") return <CardFrame testID="tool-image"><CardHead icon="image" title="Generating image…" subtitle={prompt || undefined} /></CardFrame>;
  if (status === "cancelled") return <CardFrame testID="tool-image"><CardHead icon="image" tone="muted" title={`Generate: ${prompt}`} subtitle="Not generated" /></CardFrame>;
  if (status === "error" || r.error || artifactId === null) return <CardFrame tone="danger" testID="tool-image"><CardHead icon="warning" tone="danger" title="Image generation failed" subtitle={[prompt, r.error ?? "Image not available"].filter(Boolean).join(" · ")} /></CardFrame>;
  const primary = primaryOf(manifest.data);
  if (manifest.error || (manifest.data && !primary)) return <CardFrame tone="danger" testID="tool-image"><CardHead icon="warning" tone="danger" title="Image not available" subtitle={prompt || undefined} /></CardFrame>;
  if (!primary || !headers) return <CardFrame testID="tool-image"><CardHead icon="image" title="Loading image…" subtitle={prompt || undefined} /></CardFrame>;
  const uri = api.url(primary.content_url);
  const alt = r.alt ?? prompt ?? "Generated image";
  return (
    <Pressable
      onPress={() => openSheet("image", { uri, headers, alt, downloadPath: artifactDownloadPath(artifactId), filename: primary.filename })}
      accessibilityRole="imagebutton"
      accessibilityLabel={`${alt}. Opens full screen`}
      style={st.imageCard}
      testID="tool-image"
    >
      <Image source={{ uri, headers }} style={{ width: "100%", aspectRatio: aspect }} contentFit="cover" accessibilityLabel={alt} onLoad={(e) => e.source.width && e.source.height && setAspect(e.source.width / e.source.height)} />
      <View style={st.imageFoot}>
        <Text variant="caption" tone="muted" numberOfLines={2} style={{ flex: 1 }}>
          {r.title ?? prompt}
        </Text>
        <Text variant="caption" tone="brand">
          AI generated
        </Text>
      </View>
    </Pressable>
  );
}

/** A saved artifact: its title and format, Download through the share sheet; an MP4 plays in place. */
export function ArtifactCard({ part }: { part: ToolCallPart }) {
  const scope = useScope();
  const r = (part.result ?? {}) as { status?: string; artifact_id?: number; title?: string; format?: string; files?: { role: string; filename: string; mime_type: string }[] };
  const artifactId = r.status === "saved" && typeof r.artifact_id === "number" ? r.artifact_id : null;
  const manifest = useArtifactManifest(scope, artifactId !== null && !r.format ? artifactId : null);
  if (artifactId === null) return null;
  const primary = r.files?.find((f) => f.role === "primary") ?? primaryOf(manifest.data);
  const title = r.title || (typeof part.args.title === "string" ? part.args.title : "") || manifest.data?.title || "Document";
  const format = r.format ?? manifest.data?.format ?? (manifest.isPending && !r.format ? "loading" : "file");
  const filename = primary?.filename ?? `${title}.md`;
  if (primary?.mime_type === "video/mp4" && scope.accountId) return <Mp4Card title={title} artifactId={artifactId} filename={filename} />;
  return (
    <CardFrame testID="tool-artifact">
      <CardHead icon="document" title={title} subtitle={format === "loading" ? "Loading…" : formatLabel(format)} />
      <CardDivider />
      <CardButtons>
        <DownloadButton path={artifactDownloadPath(artifactId)} filename={filename} />
      </CardButtons>
    </CardFrame>
  );
}

export function formatLabel(format: string): string {
  const names: Record<string, string> = { markdown: "Document", md: "Document", docx: "Word document", pdf: "PDF", pptx: "Slides", xlsx: "Spreadsheet", csv: "Table", html: "Interactive report", mp4: "Video", mp3: "Audio", audio: "Audio", video: "Video", image: "Image", png: "Image", flashcards: "Flashcards", quiz: "Quiz", mindmap: "Mind map", infographic: "Infographic", file: "File" };
  return names[format.toLowerCase()] ?? format.replace(/[_-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Download: fetched with the session into the cache, then the share sheet (once no sheet shows). */
export function DownloadButton({ path, filename, label = "Download", testID = "tool-download" }: { path: string; filename: string; label?: string; testID?: string }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      small
      kind="outline"
      icon="download"
      label={label}
      busy={busy}
      testID={testID}
      onPress={() => {
        setBusy(true);
        sheets.whenClear(() => {
          import("../../../lib/files/download")
            .then(({ downloadAndShare }) => downloadAndShare(path, filename))
            .catch((e) => toast(e instanceof Error && e.message ? e.message : "Couldn't download the file.", { error: true }))
            .finally(() => setBusy(false));
        });
      }}
    />
  );
}

/** An MP4 artifact played in place (expo-video), with Download. The file is fetched with the session into the cache first: the player sends no headers. */
export function Mp4Card({ title, artifactId, filename }: { title: string; artifactId: number; filename: string }) {
  const st = useStyles();
  const toast = useToast();
  const [uri, setUri] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const player = useVideoPlayer(uri, (p) => {
    p.loop = false;
  });
  const load = () => {
    setFailed(null);
    downloadToCache(artifactDownloadPath(artifactId), filename)
      .then(({ uri: u }) => setUri(u))
      .catch((e) => {
        setFailed(e instanceof Error && e.message ? e.message : "Video preview is not available");
        toast("Couldn't load the video.", { error: true });
      });
  };
  return (
    <CardFrame testID="tool-video">
      <CardHead icon="studio" title={title} subtitle="Video" />
      <CardDivider />
      {uri ? (
        <VideoView player={player} style={st.video} fullscreenOptions={{ enable: true }} allowsPictureInPicture nativeControls accessibilityLabel={`Video: ${title}`} />
      ) : (
        <View style={st.videoEmpty}>
          {failed ? (
            <Text variant="small" tone="danger">
              {failed}
            </Text>
          ) : (
            <Button small label="Play" icon="studio" onPress={load} testID="tool-video-play" />
          )}
        </View>
      )}
      <CardDivider />
      <CardButtons>
        <DownloadButton path={artifactDownloadPath(artifactId)} filename={filename} />
      </CardButtons>
    </CardFrame>
  );
}

const PHASE_LABELS: Record<string, string> = { starting: "Generating your video", preparing: "Preparing your video", authoring: "Creating scenes", narrating: "Adding narration", preflighting: "Checking your video", reviewing: "Reviewing your video", repairing: "Improving scenes", rendering: "Rendering your video", verifying: "Finalizing your video", saving: "Saving your video" };
const FAILURE_MESSAGES: Record<string, string> = { duration_limit: "The requested video is too long to render. Shorten it and try again.", quota_exceeded: "Video generation capacity is unavailable for this request. Try again later.", generation_failed: "The video could not be generated. Please try again.", render_failed: "The video could not be rendered. Please try again.", verification_failed: "The rendered video did not pass verification. Please try again.", cancelled: "The video was cancelled." };

/** A video job enqueued by a tool call (the web's EnqueueDeliverableJobToolUI): its phase every 4 s, the video once ready. */
export function DeliverableCard({ part, status }: { part: ToolCallPart; status: CardStatus }) {
  const scope = useScope();
  const r = (part.result ?? {}) as { status?: string; job_id?: number; title?: string };
  const title = r.title || (typeof part.args.title === "string" ? part.args.title : "") || "Video";
  const jobId = typeof r.job_id === "number" ? r.job_id : null;
  const job = useDeliverableJob(scope, status === "completed" ? jobId : null);
  if (status === "running" || !part.result) return <CardFrame testID="tool-deliverable"><CardHead icon="studio" title={title} subtitle="Starting video generation…" /></CardFrame>;
  if (r.status === "failed" || jobId === null) return <CardFrame tone="danger" testID="tool-deliverable"><CardHead icon="warning" tone="danger" title={title} subtitle="Video generation could not start. Please try again." /></CardFrame>;
  const j = job.data;
  if (!j) return <CardFrame testID="tool-deliverable"><CardHead icon="studio" title={title} subtitle={job.isPending ? "Loading your video…" : "This video is no longer available or you do not have access to it."} /></CardFrame>;
  if (j.status === "ready" && j.artifact_id != null && scope.accountId) return <Mp4Card title={j.title} artifactId={j.artifact_id} filename={`${j.title}.mp4`} />;
  const subtitle = j.status === "queued" ? "Generating your video" : j.status === "running" ? (PHASE_LABELS[j.phase ?? ""] ?? "Generating your video") : j.status === "cancelling" ? "Cancelling video generation" : j.status === "cancelled" ? "Video generation was cancelled" : j.status === "failed" ? (FAILURE_MESSAGES[j.failure_code ?? ""] ?? "Video generation failed. Please try again.") : "The video finished, but it is not available yet.";
  return <CardFrame tone={j.status === "failed" ? "danger" : "default"} testID="tool-deliverable"><CardHead icon="studio" title={j.title} subtitle={subtitle} /></CardFrame>;
}

/** An older podcast or video presentation made in chat: played here when its MP4 or audio artifact is known, else opened on the website (Remotion is web-only). */
export function OlderMediaCard({ part, status }: { part: ToolCallPart; status: CardStatus }) {
  const scope = useScope();
  const r = (part.result ?? {}) as { artifact_id?: number; title?: string; status?: string; error?: string; podcast_id?: number; video_presentation_id?: number };
  const kind = part.toolName === "generate_podcast" ? "Podcast" : "Video presentation";
  const title = r.title || (typeof part.args.title === "string" ? part.args.title : "") || kind;
  const artifactId = typeof r.artifact_id === "number" ? r.artifact_id : null;
  const manifest = useArtifactManifest(scope, status === "completed" ? artifactId : null);
  if (status === "running") return <CardFrame testID="tool-media"><CardHead icon="studio" title={title} subtitle={`Making the ${kind.toLowerCase()}…`} /></CardFrame>;
  if (status === "error") return <CardFrame tone="danger" testID="tool-media"><CardHead icon="warning" tone="danger" title={title} subtitle={r.error ?? `The ${kind.toLowerCase()} could not be made.`} /></CardFrame>;
  const primary = primaryOf(manifest.data);
  if (primary && scope.accountId && artifactId !== null) {
    if (primary.mime_type === "video/mp4") return <Mp4Card title={title} artifactId={artifactId} filename={primary.filename} />;
    return (
      <CardFrame testID="tool-media">
        <CardHead icon="studio" title={title} subtitle={kind} />
        <CardDivider />
        <CardButtons>
          <DownloadButton path={artifactDownloadPath(artifactId)} filename={primary.filename} label="Download" />
        </CardButtons>
      </CardFrame>
    );
  }
  return (
    <CardFrame testID="tool-media">
      <CardHead icon="studio" title={title} subtitle={`${kind}: open it on the website`} />
      <CardDivider />
      <CardButtons>
        <Button small kind="outline" icon="openOutside" label="Open on the website" onPress={() => sheets.whenClear(() => void WebBrowser.openBrowserAsync(api.url("/")).catch(() => {}))} testID="tool-media-open" />
      </CardButtons>
    </CardFrame>
  );
}

const useStyles = makeStyles((c) => ({
  imageCard: { borderRadius: radius.lg, overflow: "hidden", borderWidth: 1, borderColor: c.border, backgroundColor: c.muted },
  imageFoot: { flexDirection: "row", alignItems: "center", gap: space[2], paddingHorizontal: space[3], paddingVertical: space[2], backgroundColor: c.card },
  video: { width: "100%", aspectRatio: 16 / 9, backgroundColor: "#000" },
  videoEmpty: { aspectRatio: 16 / 9, alignItems: "center", justifyContent: "center", backgroundColor: c.muted, padding: space[4] },
}));
