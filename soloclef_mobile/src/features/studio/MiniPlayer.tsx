// The audio overview playing now, under the notebook's working strip (plan
// §5): its title and where it is, Play or Pause, and × to stop it; a tap
// opens its page, where it is. Shown in any notebook while an episode is
// loaded (lib/studio/episode.ts), so an episode started in one notebook can
// still be paused from another. Gone once stopped.
import { Pressable, View } from "react-native";

import { formatDuration } from "../../lib/studio/catalog";
import { episodePlayer, playbackTimes, stopEpisode, useEpisode } from "../../lib/studio/episode";
import { WORDS } from "../../lib/studio/labels";
import { feel } from "../../ui/haptics";
import { Icon } from "../../ui/Icon";
import { IconButton } from "../../ui/IconButton";
import { Text } from "../../ui/Text";
import { makeStyles, useTheme } from "../../ui/theme/ThemeProvider";
import { radius, space, TOUCH } from "../../ui/theme/tokens";
import { openOutput } from "./StudioPane";

export function MiniPlayer() {
  const st = useStyles();
  const { colors } = useTheme();
  const state = useEpisode();
  const { episode, status } = state;
  if (!episode) return null;
  const { position, duration } = playbackTimes(state);
  const playing = !!status?.playing;
  const fraction = duration > 0 ? position / duration : 0;
  const where = `${formatDuration(position)} / ${duration > 0 ? formatDuration(duration) : "--:--"}`;
  const toggle = () => {
    feel("choice");
    const player = episodePlayer();
    if (!player) return;
    if (playing) player.pause();
    else player.play();
  };
  return (
    <View style={st.bar} testID="mini-player">
      <View style={[st.progress, { backgroundColor: colors.border }]} accessibilityElementsHidden importantForAccessibility="no">
        <View style={{ width: `${fraction * 100}%`, height: 2, backgroundColor: colors.brand }} />
      </View>
      {/* An episode from a public link (notebookId below 1) has no page of the account's to open. */}
      <Pressable style={st.text} accessibilityRole={episode.notebookId > 0 ? "button" : undefined} accessibilityLabel={`${episode.title}, ${where}`} accessibilityHint={episode.notebookId > 0 ? "Opens the audio overview" : undefined} disabled={episode.notebookId <= 0} onPress={() => openOutput(episode.notebookId, episode.outputId)} testID="mini-player-open">
        <Icon name="audio" size={18} color={colors.mutedFg} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="label" numberOfLines={1}>
            {episode.title}
          </Text>
          <Text variant="caption" tone="muted" testID="mini-player-time">
            {where}
          </Text>
        </View>
      </Pressable>
      <IconButton icon={playing ? "pause" : "play"} label={playing ? "Pause" : WORDS.play} onPress={toggle} testID="mini-player-play" />
      <IconButton
        icon="close"
        label="Stop the audio overview"
        onPress={() => {
          feel("choice");
          stopEpisode();
        }}
        testID="mini-player-stop"
      />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  bar: { flexDirection: "row", alignItems: "center", gap: space[1], minHeight: TOUCH + 8, marginHorizontal: space[4], marginTop: space[2], paddingLeft: space[3], borderRadius: radius.md, borderWidth: 1, borderColor: c.border, backgroundColor: c.panel, overflow: "hidden" },
  progress: { position: "absolute", left: 0, right: 0, bottom: 0, height: 2 },
  text: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: space[2], minHeight: TOUCH },
}));
