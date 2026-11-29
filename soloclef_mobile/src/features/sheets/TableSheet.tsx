// A table from an answer or a note, full screen (plan §3.5, "Tables: … tap
// for full screen"): the same grid (ui/markdown/TableBlock.tsx), scrolling
// both ways in the tall sheet, with what the answer's drawing shares (its
// citation and link taps, its urlcite map), so a citation in a cell still
// opens its passage.
import type { Table } from "mdast";
import { View } from "react-native";

import { MarkdownContext, type MarkdownShared } from "../../ui/markdown/context";
import { TableBlock } from "../../ui/markdown/TableBlock";
import type { SheetContentProps } from "../../ui/sheets/SheetHost";
import { SheetHeader } from "../../ui/sheets/Sheet";

export type TableProps = { node: Table; shared: MarkdownShared };

export function TableSheet({ props, close }: SheetContentProps<TableProps>) {
  return (
    <View style={{ flex: 1, minHeight: 0 }}>
      <SheetHeader title="Table" onClose={() => close()} testID="table-sheet" />
      <MarkdownContext.Provider value={props.shared}>
        <TableBlock node={props.node} full />
      </MarkdownContext.Provider>
    </View>
  );
}
