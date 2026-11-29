// A Data Table (plan §2.5): its workbook read on the phone into a read-only
// grid, as the website's XlsxViewer shows it (features/file-viewers): sheet
// tabs when there are several, the column letters along the top and the row
// numbers down the side,
// "Showing the first 500 rows. Download the file for the full workbook."
// past MAX_DISPLAY_ROWS, and Open in Excel or Numbers and Share for the file
// (DocumentViewer.tsx's buttons). The rows are a list that draws only what
// is on screen. The workbook is read by lib/studio/workbook.ts (no server);
// a file over 15 MB or one that can't be read says why, with its text below
// when the output has one. The sheet tabs are one row the height of a tab:
// a ScrollView grows to fill its column by default (React Native gives it
// flexGrow 1), so the tabs' sideways ScrollView took half the page beside the
// grid, hundreds of points tall, until it was told not to grow (2026-10-10).
import { useMemo, useState } from "react";
import { FlatList, ScrollView, Text as RNText, View } from "react-native";

import { WORDS } from "../../../lib/studio/labels";
import type { ArtifactFile, ArtifactManifest } from "../../../lib/studio/manifest";
import { columnLabel, parseWorkbook, ParseWorkbookError, type SheetView, type WorkbookView } from "../../../lib/studio/workbook";
import { Button } from "../../../ui/Button";
import { Markdown } from "../../../ui/markdown/Markdown";
import { Text } from "../../../ui/Text";
import { makeStyles, useTheme } from "../../../ui/theme/ThemeProvider";
import { gutter, MAX_FONT_SCALE, radius, space } from "../../../ui/theme/tokens";
import { useDelayedFlag } from "../../../ui/useDelayedFlag";
import type { StudioAccess } from "../studioAccess";
import { artifactFileBytes, useArtifactFile } from "./artifactFiles";
import { OpenFileButtons } from "./DocumentViewer";

/** A column is drawn this wide: at least 64 pt, at most 240 pt, by its longest text. docs/limits.md, "Studio". */
export const GRID_MIN_COLUMN = 64;
export const GRID_MAX_COLUMN = 240;

// The grid's own measures (not limits): the row numbers' column and a row's height.
const ROW_NUMBER_WIDTH = 48;
const ROW_HEIGHT = 36;

async function readWorkbook(manifest: ArtifactManifest, file: ArtifactFile, access: StudioAccess): Promise<WorkbookView> {
  if (file.size_bytes > 15 * 1024 * 1024) throw new ParseWorkbookError("oversize", "Workbook is too large to preview");
  return parseWorkbook(await artifactFileBytes(manifest, file, access));
}

/** The web's fallback words: "XLSX files can't be previewed here. Download it to open it." and why. */
function refusal(filename: string, oversize: boolean): string {
  const ext = (filename.split(".").pop() ?? "").toUpperCase() || "This";
  return `${ext} files can't be previewed here. Download it to open it. (${oversize ? "file is too large to preview" : "workbook could not be opened"})`;
}

export function columnWidthsFor(sheet: SheetView): number[] {
  const count = Math.max(1, ...sheet.cells.map((r) => r.length));
  return Array.from({ length: count }, (_, c) => {
    const longest = Math.max(1, ...sheet.cells.map((r) => (r[c]?.text ?? "").length));
    return Math.round(Math.min(GRID_MAX_COLUMN, Math.max(GRID_MIN_COLUMN, longest * 7.2 + 20)));
  });
}

export function TableViewer({ manifest, file }: { manifest: ArtifactManifest; file: ArtifactFile }) {
  const st = useStyles();
  const loaded = useArtifactFile(manifest, file, readWorkbook);
  const [active, setActive] = useState(0);
  const waiting = useDelayedFlag(loaded.status === "loading");
  const text = manifest.markdown_representation.trim();
  if (loaded.status === "loading") {
    return (
      <View style={st.fill} testID="viewer-table">
        <View style={st.bar}>
          <OpenFileButtons manifest={manifest} file={file} testID="table" />
        </View>
        <Text tone="muted" style={st.pad} testID="table-loading">
          {waiting ? WORDS.loading : ""}
        </Text>
      </View>
    );
  }
  if (loaded.status === "error") {
    const oversize = /too large/i.test(loaded.message);
    return (
      <ScrollView contentContainerStyle={st.pad} testID="viewer-table">
        <OpenFileButtons manifest={manifest} file={file} testID="table" />
        <View style={st.notice} testID="table-error">
          <Text variant="label">Couldn&apos;t open this spreadsheet</Text>
          <Text variant="small" tone="muted">
            {refusal(file.filename, oversize)}
          </Text>
          {!oversize ? <Button small kind="secondary" icon="retry" label={WORDS.try_again} onPress={loaded.retry} testID="table-retry" /> : null}
        </View>
        {text ? <Markdown text={text} testID="document-text" /> : null}
      </ScrollView>
    );
  }
  const view = loaded.value;
  const sheet = view.sheets[active] ?? view.sheets[0];
  return (
    <View style={st.fill} testID="viewer-table">
      <View style={st.bar}>
        <OpenFileButtons manifest={manifest} file={file} testID="table" />
      </View>
      {view.sheets.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={st.tabsRow} contentContainerStyle={st.tabs} accessibilityRole="tablist" accessibilityLabel="Worksheets" testID="table-sheets">
          {view.sheets.map((entry, i) => (
            <RNText
              key={`${entry.name}-${i}`}
              accessibilityRole="tab"
              aria-selected={i === active}
              accessibilityState={{ selected: i === active }}
              onPress={() => setActive(i)}
              style={[st.tab, i === active && st.tabOn]}
              maxFontSizeMultiplier={MAX_FONT_SCALE}
              testID={`table-sheet-${i}`}
            >
              {entry.name}
            </RNText>
          ))}
        </ScrollView>
      ) : null}
      {sheet.truncated ? (
        <Text variant="caption" tone="muted" style={st.truncated} testID="table-truncated">
          {`Showing the first ${sheet.cells.length} rows. Download the file for the full workbook.`}
        </Text>
      ) : null}
      <Grid key={active} sheet={sheet} />
    </View>
  );
}

function Grid({ sheet }: { sheet: SheetView }) {
  const st = useStyles();
  const { colors } = useTheme();
  const widths = useMemo(() => columnWidthsFor(sheet), [sheet]);
  const total = widths.reduce((a, b) => a + b, 0);
  return (
    <View style={[st.fill, st.grid, { borderColor: colors.border }]} accessibilityLabel={`${sheet.name} worksheet`} testID="table-grid">
      <ScrollView horizontal bounces={false}>
        <View style={{ width: total + ROW_NUMBER_WIDTH }}>
          <View style={[st.row, st.head]}>
            <View style={[st.cell, st.rowNumber, { width: ROW_NUMBER_WIDTH }]} />
            {widths.map((w, c) => (
              <View key={c} style={[st.cell, { width: w }]}>
                <RNText style={st.headText} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                  {columnLabel(c)}
                </RNText>
              </View>
            ))}
          </View>
          <FlatList
            data={sheet.cells}
            keyExtractor={(_row, i) => String(i)}
            initialNumToRender={30}
            windowSize={7}
            getItemLayout={(_d, i) => ({ length: ROW_HEIGHT, offset: ROW_HEIGHT * i, index: i })}
            renderItem={({ item, index }) => (
              <View style={st.row} testID={`table-row-${index + 1}`}>
                <View style={[st.cell, st.rowNumber, { width: ROW_NUMBER_WIDTH }]}>
                  <RNText style={st.headText} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                    {index + 1}
                  </RNText>
                </View>
                {widths.map((w, c) => (
                  <View key={c} style={[st.cell, { width: w }]}>
                    <RNText style={st.cellText} numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                      {item[c]?.text ?? ""}
                    </RNText>
                  </View>
                ))}
              </View>
            )}
          />
        </View>
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1 },
  bar: { paddingHorizontal: gutter, paddingVertical: space[2] },
  pad: { padding: gutter, gap: space[3], paddingBottom: space[8] },
  notice: { gap: space[2], padding: space[3], borderRadius: radius.md, borderWidth: 1, borderColor: c.border },
  // The row is as tall as its tabs; the grid under it takes the rest.
  tabsRow: { flexGrow: 0, flexShrink: 0 },
  tabs: { paddingHorizontal: gutter, gap: space[1], paddingBottom: space[2], alignItems: "center" },
  tab: { color: c.mutedFg, fontSize: 13, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6, overflow: "hidden" },
  tabOn: { color: c.fg, fontWeight: "600", backgroundColor: c.muted },
  truncated: { paddingHorizontal: gutter, paddingBottom: space[2] },
  grid: { borderTopWidth: 1 },
  row: { flexDirection: "row", height: ROW_HEIGHT, borderBottomWidth: 1, borderBottomColor: c.border },
  head: { backgroundColor: c.panel },
  cell: { justifyContent: "center", paddingHorizontal: 8, borderRightWidth: 1, borderRightColor: c.border },
  rowNumber: { backgroundColor: c.panel, alignItems: "center" },
  headText: { color: c.mutedFg, fontSize: 12, fontWeight: "600" },
  cellText: { color: c.fg, fontSize: 13 },
}));
