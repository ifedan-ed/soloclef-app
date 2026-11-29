// Chat display settings kept on this phone, as the web keeps them in the
// browser (the website's atoms/chat/show-timestamps.atom.ts): off by default,
// so the stream of answers stays clean. The one store is ./timestamps.ts,
// which every chat message reads; this is its [value, set] pair for the
// Appearance switch.
import { setShowTimestamps, useShowTimestamps as useShown } from "./timestamps";

/** Whether each chat message shows its time underneath. */
export function useShowTimestamps(): [boolean, (next: boolean) => void] {
  return [useShown(), setShowTimestamps];
}
