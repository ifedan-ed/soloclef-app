// A video overview (plan §2.5): the native player (expo-video) over a signed
// media link, or the kept copy, with the phone's own controls, full screen
// and picture-in-picture; the script (the artifact's Markdown) under it.
// Playing pauses any audio overview and holds the busy flag.
import { useVideoPlayer, VideoView } from "expo-video";
import { useEffect, useState } from "react";
import { ScrollView, useWindowDimensions, View } from "react-native";

import { APP_NAME } from "../../../lib/appName/appName";
import { keptFileUri } from "../../../lib/files/kept";
import { WORDS } from "../../../lib/studio/labels";
import type { ArtifactFile, ArtifactManifest } from "../../../lib/studio/manifest";
import { mediaLinkFor } from "../../../lib/studio/mediaLinks";
import { claimPlayback, releasePlayback } from "../../../lib/studio/mediaSession";
import { Button } from "../../../ui/Button";
import { Markdown } from "../../../ui/markdown/Markdown";
import { Text } from "../../../ui/Text";
import { makeStyles } from "../../../ui/theme/ThemeProvider";
import { gutter, space } from "../../../ui/theme/tokens";
import { useDelayedFlag } from "../../../ui/useDelayedFlag";
import { useStudioAccess } from "../studioAccess";

export function VideoViewer({ manifest, file, title }: { manifest: ArtifactManifest; file: ArtifactFile; title: string }) {
  const st = useStyles();
  // Through a public link the file's own address plays with no session (studioAccess.tsx).
  const direct = useStudioAccess().directUrl(file.content_url);
  const [uri, setUri] = useState<string | null>(() => direct ?? keptFileUri(manifest.artifact_id, file.file_id));
  const [failed, setFailed] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const waiting = useDelayedFlag(!uri && !failed);
  useEffect(() => {
    if (uri) return;
    let cancelled = false;
    mediaLinkFor({ artifactId: manifest.artifact_id, fileId: file.file_id })
      .then((link) => {
        if (cancelled) return;
        if (link) setUri(link);
        else setFailed("This video can't be played right now.");
      })
      .catch(() => !cancelled && setFailed("Couldn't reach the server for this video."));
    return () => {
      cancelled = true;
    };
  }, [uri, manifest.artifact_id, file.file_id, attempt]);
  const script = manifest.markdown_representation.trim();
  return (
    <ScrollView contentContainerStyle={st.body} testID="viewer-video">
      {failed ? (
        <View style={st.notice}>
          <Text tone="danger">{failed}</Text>
          <Button small kind="secondary" icon="retry" label={WORDS.try_again} onPress={() => { setFailed(null); setAttempt((a) => a + 1); }} testID="video-retry" />
        </View>
      ) : uri ? (
        <Player key={uri} uri={uri} title={title} />
      ) : waiting ? (
        <Text tone="muted" style={{ padding: gutter }} testID="video-loading">
          {WORDS.loading}
        </Text>
      ) : null}
      {script ? (
        <View style={st.script}>
          <Markdown text={script} testID="video-script" />
        </View>
      ) : null}
    </ScrollView>
  );
}

function Player({ uri, title }: { uri: string; title: string }) {
  // As wide as the page gives it (a column on an iPad), 16:9.
  const window = useWindowDimensions();
  const [width, setWidth] = useState(window.width);
  const player = useVideoPlayer({ uri, metadata: { title, artist: APP_NAME } }, (p) => {
    p.staysActiveInBackground = true;
  });
  useEffect(() => {
    const sub = player.addListener("playingChange", ({ isPlaying }) => {
      if (isPlaying) claimPlayback("video", () => player.pause());
      else releasePlayback("video");
    });
    return () => {
      sub.remove();
      releasePlayback("video");
    };
  }, [player]);
  // The frame carries the testID (the browser build's VideoView passes none on); the player keeps its
  // name and its own controls for VoiceOver and TalkBack, so the frame is not one accessible element.
  return (
    <View testID="video-player" onLayout={(e) => setWidth(Math.round(e.nativeEvent.layout.width) || window.width)}>
      <VideoView player={player} style={{ width, height: Math.round((width * 9) / 16), backgroundColor: "#000" }} nativeControls contentFit="contain" fullscreenOptions={{ enable: true }} allowsPictureInPicture accessibilityLabel={title} />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  body: { gap: space[4], paddingBottom: space[8] },
  notice: { margin: gutter, gap: space[3], padding: space[4], borderRadius: 12, borderWidth: 1, borderColor: c.border },
  script: { paddingHorizontal: gutter },
}));
