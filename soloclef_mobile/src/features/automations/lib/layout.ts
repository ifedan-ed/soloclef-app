// Phone or iPad: from WIDE_MIN_PT the automation page and the builder dock
// two columns side by side (plan §1: "docked layout at 768 pt"); narrower,
// one column, and the builder goes step by step.
import { useWindowDimensions } from "react-native";

/** The width from which two columns are shown: 768 pt (the plan's iPad breakpoint). docs/limits.md, "Interface" (Automations). */
export const WIDE_MIN_PT = 768;

export function isWide(width: number): boolean {
  return width >= WIDE_MIN_PT;
}

export function useWide(): boolean {
  return isWide(useWindowDimensions().width);
}
