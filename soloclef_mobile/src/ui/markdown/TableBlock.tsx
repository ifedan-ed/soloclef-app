// A GFM table (plan §3.5): the web's bordered grid with a tinted header row,
// at natural column widths, scrolling sideways inside the answer's column,
// with "Swipe the table" under one wider than the column. Cells hold the
// same inline content as text (citations, code, maths). A screen reader reads
// the cells in order, row by row, so a citation in a cell stays reachable.
// Full screen (plan §3.5, "tap for full screen") opens the same table in the
// "table" sheet (features/sheets/TableSheet.tsx), scrolling both ways, its
// citations still tappable. A cell's words take the system's selection, as
// a paragraph's do (Blocks.tsx).
import type { PhrasingContent, Table, TableCell, TableRow } from "mdast";
import { memo, useState } from "react";
import { ScrollView, View } from "react-native";

import { IconButton } from "../IconButton";
import { sheets } from "../sheets/sheetQueue";
import { ReadingText } from "../ReadingText";
import { MAX_FONT_SCALE } from "../theme/tokens";
import { useMarkdown } from "./context";
import { plainText, renderInline } from "./Inline";
import { useMarkdownStyles } from "./styles";

/** A column is at least this wide and at most this wide (points): 72 and 260. docs/limits.md, "Notes". */
export const MIN_COLUMN = 72;
export const MAX_COLUMN = 260;

/** About this many points a character, at the cells' 14 pt. */
const CHAR_PT = 7.4;
const PADDING = 24;

/** Column widths from the longest line in each column, between MIN_COLUMN and MAX_COLUMN. */
export function columnWidths(rows: string[][]): number[] {
  const count = Math.max(0, ...rows.map((r) => r.length));
  return Array.from({ length: count }, (_, c) => {
    const longest = Math.max(0, ...rows.map((r) => Math.max(0, ...(r[c] ?? "").split("\n").map((l) => l.length))));
    return Math.round(Math.min(MAX_COLUMN, Math.max(MIN_COLUMN, longest * CHAR_PT + PADDING)));
  });
}

const textAlign = (a: Table["align"] extends (infer A)[] | null | undefined ? A : never) => (a === "center" ? "center" : a === "right" ? "right" : "left");

/** The same widths array while the widths are the same, so the rows (memoized) are not drawn again. */
function useSteadyWidths(widths: number[]): number[] {
  const [kept, setKept] = useState(widths);
  const same = kept.length === widths.length && kept.every((w, i) => w === widths[i]);
  if (!same) setKept(widths);
  return same ? kept : widths;
}

const RowView = memo(function RowView({ row, widths, align, head, rowKey }: { row: TableRow; widths: number[]; align: Table["align"]; head: boolean; rowKey: string }) {
  const st = useMarkdownStyles();
  const shared = useMarkdown();
  return (
    <View style={head ? st.headRow : st.row}>
      {widths.map((width, i) => {
        const c: TableCell | undefined = row.children[i];
        return (
          <View key={i} style={[st.cell, { width }]}>
            <ReadingText style={[head ? st.headText : st.cellText, { textAlign: textAlign(align?.[i] ?? null) }]} selectable={shared.selectable} maxFontSizeMultiplier={MAX_FONT_SCALE}>
              {c ? renderInline(c.children as PhrasingContent[], st, shared, `${rowKey}.${i}.`) : null}
            </ReadingText>
          </View>
        );
      })}
    </View>
  );
});

export function TableBlock({ node, full = false }: { node: Table; full?: boolean }) {
  const st = useMarkdownStyles();
  const shared = useMarkdown();
  const [room, setRoom] = useState(0);
  const [header, ...body] = node.children;
  const words = node.children.map((row) => row.children.map((cell) => plainText(cell.children as PhrasingContent[])));
  const widths = useSteadyWidths(columnWidths(words));
  const total = widths.reduce((a, b) => a + b, 0) + 2;
  const grid = (
    <ScrollView horizontal showsHorizontalScrollIndicator={full} onLayout={(e) => setRoom(e.nativeEvent.layout.width)}>
      <View style={st.table}>
        {header ? <RowView row={header} widths={widths} align={node.align} head rowKey="h" /> : null}
        {body.map((row, r) => (
          <RowView key={r} row={row} widths={widths} align={node.align} head={false} rowKey={String(r)} />
        ))}
      </View>
    </ScrollView>
  );
  if (full) {
    return (
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16 }} testID="table-full">
        {grid}
      </ScrollView>
    );
  }
  const wide = room > 0 && total > room + 1;
  return (
    <View testID="table">
      {grid}
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        {wide ? <ReadingText style={st.hint}>Swipe the table to see more →</ReadingText> : <View />}
        <IconButton icon="fit" size={16} label="Show the table full screen" onPress={() => sheets.open("table", { node, shared })} testID="table-full-open" />
      </View>
    </View>
  );
}
