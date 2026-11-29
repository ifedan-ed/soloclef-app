// A spinner shows only once a wait has lasted SPINNER_DELAY_MS (250 ms), so a
// quick answer never flashes one (plan §3.6).
import { useEffect, useState } from "react";

/** docs/limits.md, "Interface". */
export const SPINNER_DELAY_MS = 250;

export function useDelayedFlag(on: boolean, delay = SPINNER_DELAY_MS): boolean {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!on) return;
    const timer = setTimeout(() => setShown(true), delay);
    return () => {
      clearTimeout(timer);
      setShown(false);
    };
  }, [on, delay]);
  return on && shown;
}
