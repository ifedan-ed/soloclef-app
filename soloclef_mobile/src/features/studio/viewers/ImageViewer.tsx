// An infographic (plan §2.5): the picture, downloaded once with this phone's
// session into the cache (or the kept copy), drawn with expo-image inside
// a surface that pans and pinches; Share hands the file to the phone's
// share sheet (Save Image, AirDrop, another app). In the browser build the
// picture is fetched with the session and shown as a data URL.
import { Image } from "expo-image";
import { useEffect, useRef, useState } from "react";
import { Platform, View } from "react-native";

import { api } from "../../../lib/api/instance";
import { downloadToCache } from "../../../lib/files/fileCache";
import { filesAvailable } from "../../../lib/files/fs";
import { keptFileUri } from "../../../lib/files/kept";
import { WORDS } from "../../../lib/studio/labels";
import type { ArtifactFile, ArtifactManifest } from "../../../lib/studio/manifest";
import { Button } from "../../../ui/Button";
import { PanZoom, type PanZoomHandle } from "../../../ui/PanZoom";
import { Text } from "../../../ui/Text";
import { makeStyles } from "../../../ui/theme/ThemeProvider";
import { gutter, space } from "../../../ui/theme/tokens";
import { useDelayedFlag } from "../../../ui/useDelayedFlag";
import { useStudioAccess } from "../studioAccess";

export function cacheKeyFor(manifest: ArtifactManifest, file: ArtifactFile): string {
  return `artifact-${manifest.artifact_id}-${manifest.generation}-${file.file_id}`;
}

/** The picture's local URI (cache or kept copy), or a data URL in the browser build. */
export function useLocalImage(manifest: ArtifactManifest, file: ArtifactFile): { uri: string | null; error: string | null; retry: () => void } {
  // Through a public link the picture's own address needs no session: drawn from there.
  const direct = useStudioAccess().directUrl(file.content_url);
  const [uri, setUri] = useState<string | null>(() => direct ?? keptFileUri(manifest.artifact_id, file.file_id));
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (uri) return;
    let cancelled = false;
    const load = async () => {
      if (filesAvailable()) return downloadToCache(file.content_url, file.filename, cacheKeyFor(manifest, file));
      const response = await api.fetchAuthed(file.content_url);
      if (!response.ok) throw new Error(`Could not load this picture (${response.status}).`);
      const blob = await response.blob();
      return new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
      });
    };
    load()
      .then((local) => !cancelled && setUri(local))
      .catch((e: unknown) => !cancelled && setError(e instanceof Error ? e.message : "Couldn't load this picture."));
    return () => {
      cancelled = true;
    };
  }, [uri, manifest, file, attempt]);
  return { uri, error, retry: () => { setError(null); setAttempt((a) => a + 1); } };
}

export function ImageViewer({ manifest, file, title, onShare }: { manifest: ArtifactManifest; file: ArtifactFile; title: string; onShare: () => void }) {
  const st = useStyles();
  const { uri, error, retry } = useLocalImage(manifest, file);
  const waiting = useDelayedFlag(!uri && !error);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const zoom = useRef<PanZoomHandle>(null);
  const fit = size && viewport.width ? Math.min(viewport.width / size.width, viewport.height / size.height) : 1;
  const fitted = size && viewport.width ? { x: (viewport.width - size.width * fit) / 2, y: (viewport.height - size.height * fit) / 2, k: fit } : { x: 0, y: 0, k: 1 };
  useEffect(() => {
    if (size && viewport.width) zoom.current?.setView(fitted, false);
    // Only a new picture or a new viewport refits it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size, viewport.width, viewport.height]);

  if (error) {
    return (
      <View style={st.notice} testID="image-error">
        <Text tone="danger">{error}</Text>
        <Button small kind="secondary" icon="retry" label={WORDS.try_again} onPress={retry} testID="image-retry" />
      </View>
    );
  }
  return (
    <View style={st.fill} testID="viewer-image">
      <PanZoom ref={zoom} initial={fitted} onLayout={(e) => setViewport({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })} testID="image-canvas">
        {uri ? (
          <Image
            source={{ uri }}
            style={size ? { width: size.width, height: size.height } : { width: viewport.width || 1, height: viewport.height || 1 }}
            contentFit="contain"
            onLoad={(e) => e.source.width > 0 && setSize({ width: e.source.width, height: e.source.height })}
            accessible
            accessibilityRole="image"
            accessibilityLabel={title}
            testID="image-picture"
          />
        ) : null}
      </PanZoom>
      {waiting && !uri ? (
        <Text tone="muted" style={st.loading} testID="image-loading">
          {WORDS.loading}
        </Text>
      ) : null}
      <View style={st.bar}>
        <Button small kind="outline" icon="zoomOut" label="Zoom out" onPress={() => zoom.current?.zoomBy(0.8)} testID="image-zoom-out" />
        <Button small kind="outline" icon="fit" label="Fit" onPress={() => zoom.current?.setView(fitted)} testID="image-fit" />
        <Button small kind="outline" icon="zoomIn" label="Zoom in" onPress={() => zoom.current?.zoomBy(1.25)} testID="image-zoom-in" />
        {Platform.OS !== "web" ? <Button small kind="secondary" icon="share" label="Share" onPress={onShare} testID="image-share" /> : null}
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1 },
  notice: { margin: gutter, gap: space[3], padding: space[4], borderRadius: 12, borderWidth: 1, borderColor: c.border },
  loading: { position: "absolute", top: space[4], left: gutter },
  bar: { flexDirection: "row", gap: space[2], padding: space[3], justifyContent: "center", borderTopWidth: 1, borderTopColor: c.border, backgroundColor: c.bg },
}));
