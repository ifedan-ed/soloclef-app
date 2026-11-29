// How a step is drawn, the same as a row of the steps list and as the
// segment's one line (TurnTimeline.tsx): its title (the progress title while
// it runs), its icon (a mark once it is over) and the tone of its state.
import type { ActivityData, ActivityStatus } from "../../../lib/chat/activities";
import { getActivityPresentation } from "../../../lib/chat/timeline";
import { getActivityIcon } from "../../../lib/chat/toolWords";
import type { IconName } from "../../../ui/Icon";

export type StepTone = "success" | "danger" | "default" | "muted";

export type StepLook = { status: ActivityStatus; title: string; icon: IconName; tone: StepTone };

export function stepLook(activity: ActivityData, running: boolean): StepLook {
  const { status, title } = getActivityPresentation(activity, running);
  const icon: IconName = status === "completed" ? "check" : status === "awaiting_approval" || status === "error" ? "warning" : status === "cancelled" || status === "interrupted" ? "close" : getActivityIcon(activity.iconKey, activity.category);
  const tone: StepTone = status === "completed" ? "success" : status === "error" ? "danger" : status === "running" ? "default" : "muted";
  return { status, title, icon, tone };
}

/** The model's reasoning as a step (the list's Reasoning row). */
export const REASONING_ICON: IconName = "memory";
