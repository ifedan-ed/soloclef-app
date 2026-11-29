// The working strip's words for a turn (features/chat/chatStore.ts puts the
// chat's item in): "Stopping…", "Waiting for your approval", or the step
// running now in the backend's words ("Reading pages (2/3)"), read from the
// turn's steps (lib/live/turnProgress.ts) whether they came from this phone's
// stream or the saved progress.
import type { TurnProgress } from "../../../lib/live/turnProgress";

/** What the strip says the turn is doing: "Stopping…", "Waiting for your approval", or the step running now. */
export function stripStatus(progress: TurnProgress | null, stopping: boolean): string | undefined {
  if (stopping) return "Stopping…";
  if (progress?.timing === "paused") return progress.current ? `Waiting for you: ${progress.current}` : "Waiting for your approval";
  return progress?.current ?? undefined;
}
