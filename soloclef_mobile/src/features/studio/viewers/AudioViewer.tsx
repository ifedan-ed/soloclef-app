// An audio overview (plan §2.5): the app's one audio player (lib/studio/
// episode.ts, expo-audio) over a signed media link, or the kept copy,
// playing on in the background, on the lock screen and after this page is
// left (the notebook's mini player steers it then); skip back 15 s and
// forward 30 s, speed, a bar to scrub; the transcript in turns under it, the
// turn probably being spoken marked as playback goes (estimated by
// characters: lib/studio/transcript.ts). Playing holds the busy flag and
// pauses any video (lib/studio/mediaSession.ts).
import { useEffect, useRef, useState } from "react";
import { type AccessibilityActionEvent, Platform, Pressable, ScrollView, View } from "react-native";

import { keptFileUri } from "../../../lib/files/kept";
import { formatDuration } from "../../../lib/studio/catalog";
import { WORDS } from "../../../lib/studio/labels";
import type { ArtifactFile, ArtifactManifest } from "../../../lib/studio/manifest";
import { mediaLinkFor } from "../../../lib/studio/mediaLinks";
import { type Episode, episodePlayer, loadEpisode, playbackTimes, setEpisodeRate, useEpisode } from "../../../lib/studio/episode";
import { linesFromMarkdown, turnAtTime } from "../../../lib/studio/transcript";
import { Button } from "../../../ui/Button";
import { feel } from "../../../ui/haptics";
import { Icon } from "../../../ui/Icon";
import { Text } from "../../../ui/Text";
import { makeStyles, useTheme } from "../../../ui/theme/ThemeProvider";
import { gutter, radius, space, TOUCH } from "../../../ui/theme/tokens";
import { useDelayedFlag } from "../../../ui/useDelayedFlag";
import { useStudioAccess } from "../studioAccess";

/** Skip back 15 s, forward 30 s (the web's player has neither; podcast apps' usual). docs/limits.md, "Studio". */
export const SKIP_BACK_S = 15;
export const SKIP_FORWARD_S = 30;
/** The speeds offered, in turn. docs/limits.md, "Studio". */
export const SPEEDS: readonly number[] = [0.75, 1, 1.25, 1.5, 2];

export function AudioViewer({ notebookId, outputId, manifest, file, title, durationSeconds }: { notebookId: number; outputId: number; manifest: ArtifactManifest; file: ArtifactFile; title: string; durationSeconds: number | null }) {
  const st = useStyles();
  const key = `${manifest.artifact_id}:${file.file_id}`;
  const playing = useEpisode();
  // Already loaded (back from the mini player): no new link, the place kept.
  const loaded = playing.episode?.key === key ? playing.episode.uri : null;
  // Through a public link the file's own address plays with no session (studioAccess.tsx).
  const direct = useStudioAccess().directUrl(file.content_url);
  const [uri, setUri] = useState<string | null>(() => loaded ?? direct ?? keptFileUri(manifest.artifact_id, file.file_id));
  const [failed, setFailed] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const waiting = useDelayedFlag(!uri && !failed);
  const lines = linesFromMarkdown(manifest.markdown_representation);

  useEffect(() => {
    if (uri) return;
    let cancelled = false;
    mediaLinkFor({ artifactId: manifest.artifact_id, fileId: file.file_id })
      .then((link) => {
        if (cancelled) return;
        if (link) setUri(link);
        else setFailed("This recording can't be played right now.");
      })
      .catch(() => !cancelled && setFailed("Couldn't reach the server for this recording."));
    return () => {
      cancelled = true;
    };
  }, [uri, manifest.artifact_id, file.file_id, attempt]);

  return (
    <ScrollView contentContainerStyle={st.body} testID="viewer-audio">
      {failed ? (
        <View style={st.notice}>
          <Text tone="danger">{failed}</Text>
          <Button small kind="secondary" icon="retry" label={WORDS.try_again} onPress={() => { setFailed(null); setAttempt((a) => a + 1); }} testID="audio-retry" />
        </View>
      ) : uri ? (
        <Player key={key} episode={{ key, uri, title, notebookId, outputId, durationHint: durationSeconds }} lines={lines} />
      ) : waiting ? (
        <Text tone="muted" testID="audio-loading">
          {WORDS.loading}
        </Text>
      ) : null}
    </ScrollView>
  );
}

function Player({ episode, lines }: { episode: Episode; lines: ReturnType<typeof linesFromMarkdown> }) {
  const st = useStyles();
  const { colors } = useTheme();
  const { title } = episode;
  const state = useEpisode();
  // This page's episode, or nothing if another took its place (a tap on Play loads it again).
  const live = state.episode?.key === episode.key;
  const status = live ? state.status : null;
  const [barWidth, setBarWidth] = useState(1);
  const [follow, setFollow] = useState(true);
  const transcript = useRef<ScrollView>(null);
  const turnY = useRef<number[]>([]);

  // Ready to play when the page opens (its length known); nothing stops it when the page goes.
  useEffect(() => {
    loadEpisode(episode);
    // The episode is its key's: a new object for the same file changes nothing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [episode.key]);
  const player = () => (live ? episodePlayer() : null) ?? loadEpisode(episode);

  const { position, duration } = playbackTimes(live ? state : { episode, status: null });
  const playingNow = !!status?.playing;
  const speed = (live ? state.rate : undefined) ?? 1;
  const fraction = duration > 0 ? position / duration : 0;
  const seek = (seconds: number) => void player().seekTo(Math.max(0, Math.min(duration || seconds, seconds)));
  const toggle = () => {
    feel("choice");
    const p = player();
    if (playingNow) {
      p.pause();
      return;
    }
    if (status?.didJustFinish || (duration > 0 && position >= duration - 0.5)) void p.seekTo(0);
    p.play();
  };
  const cycleSpeed = () => {
    const at = SPEEDS.indexOf(speed);
    player();
    setEpisodeRate(SPEEDS[(at < 0 ? SPEEDS.indexOf(1) : at + 1) % SPEEDS.length]);
  };
  const onBarAction = (e: AccessibilityActionEvent) => {
    if (e.nativeEvent.actionName === "increment") seek(position + SKIP_FORWARD_S);
    if (e.nativeEvent.actionName === "decrement") seek(position - SKIP_BACK_S);
  };

  const turn = turnAtTime(lines, position, duration);
  useEffect(() => {
    if (!follow || turn < 0 || !playingNow) return;
    const y = turnY.current[turn];
    if (typeof y === "number") transcript.current?.scrollTo({ y: Math.max(0, y - 24), animated: true });
  }, [turn, follow, playingNow]);

  return (
    <View style={st.player} testID="audio-player">
      <Pressable
        accessibilityRole="adjustable"
        accessibilityLabel={`${title}, ${formatDuration(position)} of ${duration > 0 ? formatDuration(duration) : "unknown"}`}
        accessibilityValue={{ min: 0, max: Math.round(duration), now: Math.round(position) }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={onBarAction}
        onLayout={(e) => setBarWidth(Math.max(1, e.nativeEvent.layout.width))}
        onPress={(e) => duration > 0 && seek((e.nativeEvent.locationX / barWidth) * duration)}
        style={st.barHit}
        testID="audio-bar"
      >
        <View style={[st.bar, { backgroundColor: colors.border }]}>
          <View style={[st.barFill, { width: `${fraction * 100}%`, backgroundColor: colors.brand }]} />
        </View>
      </Pressable>
      <View style={st.times}>
        <Text variant="caption" tone="muted" testID="audio-position">
          {formatDuration(position)}
        </Text>
        <Text variant="caption" tone="muted" testID="audio-duration">
          {duration > 0 ? formatDuration(duration) : "--:--"}
        </Text>
      </View>
      <View style={st.controls}>
        <SkipButton icon="skipBack" seconds={SKIP_BACK_S} label={`Back ${SKIP_BACK_S} seconds`} onPress={() => seek(position - SKIP_BACK_S)} testID="audio-back" />
        <Pressable onPress={toggle} accessibilityRole="button" accessibilityLabel={playingNow ? "Pause" : WORDS.play} testID="audio-play" style={[st.play, { backgroundColor: colors.primary }]}>
          <Icon name={playingNow ? "pause" : "play"} size={30} color={colors.primaryFg} />
        </Pressable>
        <SkipButton icon="skipForward" seconds={SKIP_FORWARD_S} label={`Forward ${SKIP_FORWARD_S} seconds`} onPress={() => seek(position + SKIP_FORWARD_S)} testID="audio-forward" />
      </View>
      <View style={st.row}>
        <Pressable onPress={cycleSpeed} accessibilityRole="button" accessibilityLabel={`Playback speed ${speed}×`} accessibilityHint="Changes to the next speed" testID="audio-speed" style={[st.pill, { borderColor: colors.border }]}>
          <Text variant="small">{`${speed}×`}</Text>
        </Pressable>
        {status?.isBuffering ? (
          <Text variant="caption" tone="muted" accessibilityLiveRegion="polite">
            Buffering…
          </Text>
        ) : null}
        {lines.length ? (
          <Pressable onPress={() => setFollow((f) => !f)} accessibilityRole="switch" accessibilityLabel="Follow the transcript" aria-checked={follow} accessibilityState={{ checked: follow }} testID="audio-follow" style={[st.pill, { borderColor: colors.border }, follow && { backgroundColor: colors.muted }]}>
            <Text variant="small">Follow</Text>
          </Pressable>
        ) : null}
      </View>
      {lines.length ? (
        <ScrollView ref={transcript} style={st.transcript} nestedScrollEnabled testID="audio-transcript">
          {lines.map((line, i) => (
            <Pressable
              key={line.key}
              onLayout={(e) => {
                turnY.current[i] = e.nativeEvent.layout.y;
              }}
              accessibilityRole="button"
              accessibilityLabel={`${line.label}: ${line.text}`}
              accessibilityHint="Plays from about here"
              onPress={() => duration > 0 && seek((turnFraction(lines, i)) * duration)}
              style={[st.turn, i === turn && { backgroundColor: colors.panel }]}
              testID={`audio-turn-${i}`}
            >
              <Text variant="small">
                <Text variant="label" tone="brand">
                  {line.label}:{" "}
                </Text>
                <Text variant="small" tone={i === turn ? "default" : "muted"}>
                  {line.text}
                </Text>
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
    </View>
  );
}

/** Back or forward by some seconds: the circular arrow with the seconds inside it. */
function SkipButton({ icon, seconds, label, onPress, testID }: { icon: "skipBack" | "skipForward"; seconds: number; label: string; onPress: () => void; testID: string }) {
  const st = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={() => {
        feel("choice");
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
      hitSlop={6}
      style={({ pressed }) => [st.skip, pressed && { backgroundColor: colors.muted }]}
    >
      <Icon name={icon} size={34} color={colors.fg} />
      <Text style={[st.skipSeconds, { color: colors.fg }]} maxFontSizeMultiplier={1} accessibilityElementsHidden importantForAccessibility="no">
        {seconds}
      </Text>
    </Pressable>
  );
}

/** Where turn `i` starts, as a share of the whole transcript's characters. */
function turnFraction(lines: ReturnType<typeof linesFromMarkdown>, i: number): number {
  const weight = (l: (typeof lines)[number]) => l.text.length + l.label.length + 1;
  const total = lines.reduce((sum, l) => sum + weight(l), 0) || 1;
  return lines.slice(0, i).reduce((sum, l) => sum + weight(l), 0) / total;
}

const useStyles = makeStyles((c) => ({
  body: { padding: gutter, gap: space[4], paddingBottom: space[8] },
  notice: { gap: space[3], padding: space[4], borderRadius: radius.md, borderWidth: 1, borderColor: c.border },
  player: { borderWidth: 1, borderColor: c.border, borderRadius: radius.lg, padding: space[4], gap: space[2], backgroundColor: c.card },
  barHit: { paddingVertical: 12 },
  bar: { height: 4, borderRadius: 2, overflow: "hidden" },
  barFill: { height: 4 },
  times: { flexDirection: "row", justifyContent: "space-between" },
  controls: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: space[6] },
  skip: { width: 56, height: 56, borderRadius: 28, alignItems: "center", justifyContent: "center" },
  skipSeconds: { position: "absolute", fontSize: 10, fontWeight: "700", top: 21 },
  play: { width: 64, height: 64, borderRadius: 32, alignItems: "center", justifyContent: "center" },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: space[3] },
  pill: { minHeight: TOUCH - 8, borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: space[3], justifyContent: "center" },
  transcript: { maxHeight: 360, marginTop: space[2] },
  turn: { paddingVertical: space[2], paddingHorizontal: space[2], borderRadius: radius.sm, minHeight: Platform.OS === "web" ? 0 : TOUCH - 8 },
}));
