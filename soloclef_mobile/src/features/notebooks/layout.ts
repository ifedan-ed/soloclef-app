// How the Notebooks home and a notebook lay out by the window's width (plan
// §1, "iPad / wide screens"): on a phone the panes stack behind the
// Sources | Chat | Studio switch; from DOCKED_MIN_PT the sources dock on the
// left beside the pane chosen; from COLUMNS_MIN_PT all three stand side by
// side and the switch goes. The home's grid grows from two cards across to
// three and four. Nothing else changes: the same panes, the same stores.
import { useWindowDimensions } from "react-native";

/** Sources dock on the left from 768 pt across (an iPad in portrait, a split screen). docs/limits.md, "Interface". */
export const DOCKED_MIN_PT = 768;
/** Sources | Chat | Studio side by side from 1024 pt across (an iPad in landscape). docs/limits.md, "Interface". */
export const COLUMNS_MIN_PT = 1024;
/** The sources column's width when docked, in pt. */
export const DOCKED_SOURCES_PT = 320;

export type NotebookLayout = "stack" | "docked" | "columns";

export function notebookLayout(width: number): NotebookLayout {
  if (width >= COLUMNS_MIN_PT) return "columns";
  if (width >= DOCKED_MIN_PT) return "docked";
  return "stack";
}

/** Cards across the home's grid: 2 on a phone, 3 from DOCKED_MIN_PT, 4 from COLUMNS_MIN_PT. */
export function homeColumns(width: number): number {
  return width >= COLUMNS_MIN_PT ? 4 : width >= DOCKED_MIN_PT ? 3 : 2;
}

/** Empty cells that fill the grid's last row, so an odd card keeps its column's width. */
export function gridFillers(count: number, columns: number): number {
  if (columns <= 1 || count === 0) return 0;
  return (columns - (count % columns)) % columns;
}

export function useNotebookLayout(): NotebookLayout {
  return notebookLayout(useWindowDimensions().width);
}

export function useHomeColumns(): number {
  return homeColumns(useWindowDimensions().width);
}
