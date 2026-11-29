// The card for the chat's page readers (web_crawl, and browse_page, the
// browser reader): the web's features/page-reader/ui/page-reader-card.tsx
// drawn natively. One line saying how many pages were read, then one row
// per page: its site and path, and how it fared. A read page unfolds to the
// start of its text as the model read it; a page with no text shows why in
// its row. Each page opens in the browser sheet. Labels only (UI text
// minimal): the reader's own sentence is the one explanation, and only on a
// page that was not read.
import * as WebBrowser from "expo-web-browser";
import { useState } from "react";
import { Pressable, View } from "react-native";

import { pageAddress, pageReaderSummary, pageState, type PageReaderCard as CardData, type PageReaderPage } from "../../../lib/chat/pageReader";
import { Icon, type IconName } from "../../../ui/Icon";
import { IconButton } from "../../../ui/IconButton";
import { sheets } from "../../../ui/sheets/sheetQueue";
import { Text } from "../../../ui/Text";
import { makeStyles, useTheme } from "../../../ui/theme/ThemeProvider";
import { space } from "../../../ui/theme/tokens";
import { CardDivider, CardFrame, CardHead } from "./CardFrame";

// The page is one the model chose: it opens in the browser sheet, which has
// no hold on the app, once any open sheet is out of the way (one modal at a time).
const openPage = (href: string) => sheets.whenClear(() => void WebBrowser.openBrowserAsync(href).catch(() => {}));

const STATUS_LOOK: Record<PageReaderPage["status"], { icon: IconName; spoken: string }> = {
  success: { icon: "circleCheck", spoken: "read" },
  empty: { icon: "unknownFile", spoken: "no text" },
  failed: { icon: "alert", spoken: "not read" },
};

export function PageReaderCard({ card }: { card: CardData }) {
  const st = useStyles();
  const { colors } = useTheme();
  const noneRead = card.succeeded === 0;
  const someMissed = !noneRead && card.succeeded < card.total;
  return (
    <CardFrame testID="tool-pages">
      <CardHead
        icon="globe"
        title={pageReaderSummary(card)}
        tone={noneRead ? "danger" : "default"}
        right={noneRead || someMissed ? <Icon name="alert" size={16} color={noneRead ? colors.dangerText : colors.warningText} /> : undefined}
        testID="tool-pages-head"
      />
      <CardDivider />
      <View style={st.rows}>
        {card.pages.map((page, index) => (
          // The same address may be asked for twice in one call: the index keeps them apart; the list is fixed once the call has ended.
          <PageRow key={`${index}:${page.url}`} page={page} index={index} />
        ))}
      </View>
    </CardFrame>
  );
}

function PageRow({ page, index }: { page: PageReaderPage; index: number }) {
  const st = useStyles();
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const { host, rest, href } = pageAddress(page.url);
  const look = STATUS_LOOK[page.status];
  const color = page.status === "success" ? colors.successText : page.status === "empty" ? colors.warningText : colors.dangerText;
  const reason = pageState(page);
  const preview = page.status === "success" && page.content_preview ? page.content_preview : null;
  const testID = `tool-pages-row-${index}`;

  const address = (
    <View style={st.texts}>
      <Text variant="small" numberOfLines={1} testID={`${testID}-host`}>
        {host}
      </Text>
      {rest ? (
        <Text variant="caption" tone="muted" numberOfLines={1}>
          {rest}
        </Text>
      ) : null}
      {reason ? (
        <Text variant="caption" tone="muted" numberOfLines={4} testID={`${testID}-reason`}>
          {reason}
        </Text>
      ) : null}
    </View>
  );
  const statusIcon = (
    <View style={st.status}>
      <Icon name={look.icon} size={16} color={color} />
    </View>
  );

  // A read page with text to show unfolds on a tap and opens from the button
  // beside it; any other page has nothing to unfold, so a tap opens it.
  return (
    <View testID={testID}>
      <View style={st.row}>
        {preview ? (
          <Pressable onPress={() => setOpen((v) => !v)} accessibilityRole="button" aria-expanded={open} accessibilityLabel={`${host}${rest}, ${look.spoken}`} style={st.press} testID={`${testID}-toggle`}>
            {statusIcon}
            {address}
            <Icon name={open ? "chevronUp" : "chevronDown"} size={16} color={colors.mutedFg} />
          </Pressable>
        ) : href ? (
          <Pressable onPress={() => openPage(href)} accessibilityRole="link" accessibilityLabel={`Open ${host}${rest}, ${look.spoken}${reason ? `. ${reason}` : ""}`} style={st.press} testID={`${testID}-open`}>
            {statusIcon}
            {address}
            {/* In the same column as a read page's Open button. */}
            <View style={st.trail}>
              <Icon name="openOutside" size={16} color={colors.mutedFg} />
            </View>
          </Pressable>
        ) : (
          // An address in another scheme is shown, never opened.
          <View style={st.press} accessible accessibilityLabel={`${host}, ${look.spoken}${reason ? `. ${reason}` : ""}`}>
            {statusIcon}
            {address}
          </View>
        )}
        {preview && href ? <IconButton icon="openOutside" size={16} color={colors.mutedFg} label={`Open ${host}`} onPress={() => openPage(href)} testID={`${testID}-open`} /> : null}
      </View>
      {preview && open ? (
        // The start of the page as the model read it: plain text, never markup.
        <Text variant="caption" tone="muted" selectable style={st.preview} testID={`${testID}-preview`}>
          {preview}
        </Text>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles(() => ({
  rows: { paddingHorizontal: space[4], paddingVertical: space[1] },
  row: { flexDirection: "row", alignItems: "center", gap: space[1] },
  press: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: space[3], minHeight: 44, paddingVertical: space[1] },
  trail: { width: 44, alignItems: "center" },
  status: { alignSelf: "flex-start", paddingTop: 2 },
  texts: { flex: 1, minWidth: 0, gap: 2 },
  preview: { paddingLeft: space[6] + space[1], paddingBottom: space[2], lineHeight: 17 },
}));
