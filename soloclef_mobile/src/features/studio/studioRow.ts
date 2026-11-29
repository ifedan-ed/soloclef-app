// The one layout every row of a notebook's Studio list shares, an output
// (OutputRow.tsx) or a note (features/notes/studio/StudioNoteRow.tsx): the
// two were laid out each on its own and drifted apart (on the iPhone
// simulator, 2026-11-12, a note's icon sat 4 pt right of an output's, and its
// title 8 pt further), so the list had no left edge. The icon starts at the
// screen's gutter, under the Generate tiles above, and the words a fixed gap
// after it, in both.
import type { ViewStyle } from "react-native";

import type { Palette } from "../../ui/theme/tokens";
import { gutter, radius, space, TOUCH } from "../../ui/theme/tokens";

/** A Studio row: the icon at the gutter, the words after it, the same height for both kinds. */
export const studioRow: ViewStyle = { flexDirection: "row", alignItems: "center", gap: space[3], minHeight: TOUCH + 12, paddingLeft: gutter, paddingVertical: space[1] };

/** A row with nothing pressable at its right end (a note) keeps the gutter there too. */
export const studioRowEnd: ViewStyle = { paddingRight: gutter };

/** A row ending in round buttons (an output's Play and …): their own 44 pt boxes make the room, so only a little is added. */
export const studioRowEndButtons: ViewStyle = { paddingRight: space[1] };

/** The kind's icon on its quiet square, the same size in both. */
export const studioBadge = (c: Palette): ViewStyle => ({ width: 32, height: 32, borderRadius: radius.sm, backgroundColor: c.muted, alignItems: "center", justifyContent: "center" });
