// Phone and iPad layouts (plan §1): from WIDE_PT a page's reading content is
// held to READING_MAX_PT and centred, so a line never runs the width of an
// iPad; lists and sheets fill the width either way. The one rule is
// ui/layout/useWide.ts; these are the Sources screens' names for it.
import { COLUMN_MAX_WIDTH } from "./layout/useWide";

export { useWide, WIDE_MIN_WIDTH as WIDE_PT, COLUMN_MAX_WIDTH as READING_MAX_PT } from "./layout/useWide";

/** The style that centres reading content on a wide screen. */
export function useReadingWidth(): { maxWidth: number; width: "100%"; alignSelf: "center" } {
  return { maxWidth: COLUMN_MAX_WIDTH, width: "100%", alignSelf: "center" };
}
