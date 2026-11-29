// One thing plays at a time (plan §5): the app has one audio session, so
// starting a video pauses the audio overview and the other way round. Each
// player claims the session when it starts and is told to pause when
// another claims it. Playing also holds the busy flag, so no over-the-air
// update restarts the app mid-episode (plan §7).
import { setBusy } from "../busy/busy";

type Claim = { key: string; pause: () => void };

let holder: Claim | null = null;

/** `pause` is called if something else starts playing. */
export function claimPlayback(key: string, pause: () => void): void {
  if (holder && holder.key !== key) {
    try {
      holder.pause();
    } catch {
      // The other player may already be gone.
    }
  }
  holder = { key, pause };
  setBusy(`media:${key}`, true);
}

export function releasePlayback(key: string): void {
  if (holder?.key === key) holder = null;
  setBusy(`media:${key}`, false);
}

/** For tests. */
export function playbackHolder(): string | null {
  return holder?.key ?? null;
}
