// Wide screens (an iPad, a phone held sideways, a big window in the browser
// build): a page's reading column is held to a comfortable width and
// centred, as the website holds its pages to max-w-3xl, instead of running
// edge to edge (plan §1 "iPad / wide screens", §2 P7).
import { useWindowDimensions, type ViewStyle } from "react-native";

/** From this width the layout is the wide one: 768 pt (the plan's docked layout). docs/limits.md, "Interface". */
export const WIDE_MIN_WIDTH = 768;

/** A reading column's width on a wide screen: 720 pt (about the website's max-w-3xl). docs/limits.md, "Interface". */
export const COLUMN_MAX_WIDTH = 720;

export function useWide(): boolean {
  const { width } = useWindowDimensions();
  return width >= WIDE_MIN_WIDTH;
}

/** The style that centres a column on a wide screen; nothing on a phone. */
export function useColumn(): ViewStyle {
  const wide = useWide();
  return wide ? { width: "100%", maxWidth: COLUMN_MAX_WIDTH, alignSelf: "center" } : {};
}
