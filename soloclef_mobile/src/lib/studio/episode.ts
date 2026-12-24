// The audio overview playing now, app-wide (plan §5, "one app-wide audio
// player owns the audio session"): the player outlives the output's page, so
// an episode keeps playing while the person reads the chat or the sources,
// with the mini player in the notebook (features/studio/MiniPlayer.tsx), the
// lock screen and the Control Centre to steer it. One episode at a time:
// loading another stops this one. It plays on in the background
// (enableBackgroundPlayback in app.json), pauses any video
// (mediaSession.ts), holds the busy flag while it plays, and stops at
// sign-out.
import { type AudioPlayer, type AudioStatus, createAudioPlayer, setAudioModeAsync } from "expo-audio";
import { useSyncExternalStore } from "react";

import { onSignOut } from "../../features/auth/signOutSteps";
import { APP_NAME } from "../appName/appName";
import { claimPlayback, releasePlayback } from "./mediaSession";

/** The player reports its position twice a second. docs/limits.md, "Studio". */
export const STATUS_INTERVAL_MS = 500;

export type Episode = {
  /** One file of one artifact: "artifactId:fileId". */
  key: string;
  uri: string;
  title: string;
  notebookId: number;
  outputId: number;
  /** The output's own duration, until the file says its own. */
  durationHint: number | null;
};

/** `rate` is the speed chosen (the player's own status says it only once it next reports). */
export type EpisodeSnapshot = { episode: Episode | null; status: AudioStatus | null; rate?: number };

let current: { episode: Episode; player: AudioPlayer; sub: { remove(): void } } | null = null;
let snapshot: EpisodeSnapshot = { episode: null, status: null, rate: 1 };
const listeners = new Set<() => void>();

function publish(next: EpisodeSnapshot) {
  snapshot = next;
  listeners.forEach((fn) => fn());
}

const PLAYBACK_KEY = "audio";

/**
 * The player for `episode`: the one playing already if it is this file (its
 * place kept), else a new one in place of whatever played before.
 */
export function loadEpisode(episode: Episode): AudioPlayer {
  if (current && current.episode.key === episode.key) {
    if (current.episode.title !== episode.title) {
      current.episode = { ...current.episode, title: episode.title };
      try {
        current.player.updateLockScreenMetadata({ title: episode.title, artist: APP_NAME });
      } catch {
        // No lock screen here (the browser build).
      }
      publish({ ...snapshot, episode: current.episode });
    }
    return current.player;
  }
  stopEpisode();
  setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: "doNotMix" }).catch(() => {});
  const player = createAudioPlayer({ uri: episode.uri }, { updateInterval: STATUS_INTERVAL_MS });
  try {
    player.setActiveForLockScreen(true, { title: episode.title, artist: APP_NAME }, { showSeekBackward: true, showSeekForward: true });
  } catch {
    // No lock screen here (the browser build).
  }
  let wasPlaying = false;
  const sub = player.addListener("playbackStatusUpdate", (status: AudioStatus) => {
    if (status.playing !== wasPlaying) {
      wasPlaying = status.playing;
      if (status.playing) claimPlayback(PLAYBACK_KEY, () => player.pause());
      else releasePlayback(PLAYBACK_KEY);
    }
    if (current?.player === player) publish({ ...snapshot, episode: current.episode, status });
  });
  current = { episode, player, sub };
  publish({ episode, status: null, rate: 1 });
  return player;
}

/** Play the loaded episode at `rate` (1 is normal). */
export function setEpisodeRate(rate: number): void {
  if (!current) return;
  current.player.setPlaybackRate(rate);
  publish({ ...snapshot, rate });
}

/** The player of the episode loaded now, if any. */
export function episodePlayer(): AudioPlayer | null {
  return current?.player ?? null;
}

/** Stop and forget the episode (the mini player's ×, another episode, sign-out). */
export function stopEpisode(): void {
  if (!current) return;
  const { player, sub } = current;
  current = null;
  try {
    sub.remove();
    player.pause();
    player.clearLockScreenControls();
    player.remove();
  } catch {
    // Already released.
  }
  releasePlayback(PLAYBACK_KEY);
  publish({ episode: null, status: null, rate: 1 });
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** What is loaded and where it is, now (outside React). */
export function currentEpisode(): EpisodeSnapshot {
  return snapshot;
}

export function useEpisode(): EpisodeSnapshot {
  return useSyncExternalStore(subscribe, () => snapshot, () => snapshot);
}

/** Where playback is and how long the episode is, in seconds (the hint until the file knows). */
export function playbackTimes(state: EpisodeSnapshot): { position: number; duration: number } {
  const duration = state.status?.duration || state.episode?.durationHint || 0;
  const position = Math.min(state.status?.currentTime || 0, duration || Number.POSITIVE_INFINITY);
  return { position, duration };
}

onSignOut("streams", stopEpisode);
