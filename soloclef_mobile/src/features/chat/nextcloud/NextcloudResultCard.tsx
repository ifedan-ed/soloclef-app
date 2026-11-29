// What a Nextcloud contact, calendar or notes tool found or changed, in an
// answer: the website's features/nextcloud-pim/ui/nextcloud-result-card.tsx
// drawn natively. A read is one line ("3 events", "No contacts") with its
// rows under it (a title, and an event's time and calendar), folded when the
// list is long; a change made is one line ("Added an event: Ward round")
// with Open, which shows it in Nextcloud in the browser sheet. Names and
// times only: that is all the server's card holds.
import * as WebBrowser from "expo-web-browser";
import { useState } from "react";
import { Pressable, View } from "react-native";

import { itemWhen, NEXTCLOUD_OPEN_ROWS, nextcloudCardSummary, type NextcloudCardData, type NextcloudCardItem } from "../../../lib/chat/nextcloudCard";
import { Icon, type IconName } from "../../../ui/Icon";
import { sheets } from "../../../ui/sheets/sheetQueue";
import { Text } from "../../../ui/Text";
import { makeStyles, useTheme } from "../../../ui/theme/ThemeProvider";
import { space } from "../../../ui/theme/tokens";
import { CardDivider, CardFrame } from "../tools/CardFrame";

// The link is the server's (the item in the person's own Nextcloud); it
// opens in the browser sheet, which has no hold on the app, once any open
// sheet is out of the way (one modal at a time).
const openLink = (href: string) => sheets.whenClear(() => void WebBrowser.openBrowserAsync(href).catch(() => {}));

/** A contact, a note, else a calendar: the website's KindIcon. */
function kindIcon(kind: string): IconName {
  if (kind.startsWith("contact")) return "user";
  if (kind.startsWith("note")) return "stickyNote";
  return "calendar";
}

function Row({ entry, testID }: { entry: NextcloudCardItem; testID: string }) {
  const st = useStyles();
  const when = itemWhen(entry);
  return (
    <View style={st.row} testID={testID}>
      <Text variant="small" numberOfLines={1}>
        {entry.title}
      </Text>
      {when || entry.where ? (
        <View style={st.meta}>
          {when ? (
            <Text variant="caption" tone="muted" style={st.when} testID={`${testID}-when`}>
              {when}
            </Text>
          ) : null}
          {entry.where ? (
            <Text variant="caption" tone="muted" numberOfLines={1} style={st.where}>
              {entry.where}
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

/** A change made: one line, and Open when the server gave its link. */
function ChangeLine({ data }: { data: NextcloudCardData }) {
  const st = useStyles();
  const { colors } = useTheme();
  const change = data.change;
  if (!change) return null;
  const summary = nextcloudCardSummary(data);
  // Only a web address is opened; anything else the server sent is shown, never followed.
  const link = change.link && /^https?:\/\//i.test(change.link) ? change.link : null;
  return (
    <CardFrame testID="tool-nextcloud">
      <View style={st.line}>
        <Icon name={kindIcon(change.kind)} size={16} color={colors.mutedFg} />
        <Text variant="small" numberOfLines={1} style={st.grow} testID="tool-nextcloud-summary">
          {summary}
          <Text variant="small" tone="muted">{`: ${change.title}`}</Text>
        </Text>
        {link ? (
          <Pressable onPress={() => openLink(link)} accessibilityRole="link" accessibilityLabel={`Open ${change.title} in Nextcloud`} hitSlop={8} style={st.open} testID="tool-nextcloud-open">
            <Text variant="caption" tone="muted">
              Open
            </Text>
            <Icon name="openOutside" size={12} color={colors.mutedFg} />
          </Pressable>
        ) : null}
      </View>
    </CardFrame>
  );
}

/** What one read found: a line, and the rows under it. */
export function NextcloudResultCard({ card: data }: { card: NextcloudCardData }) {
  const st = useStyles();
  const { colors } = useTheme();
  // A long list starts folded so one search does not push the answer off the screen.
  const [open, setOpen] = useState(data.items.length <= NEXTCLOUD_OPEN_ROWS);
  if (data.kind === "change") return <ChangeLine data={data} />;
  const empty = data.items.length === 0;
  const summary = nextcloudCardSummary(data);
  const shown = open && !empty;
  return (
    <CardFrame testID="tool-nextcloud">
      <Pressable
        disabled={empty}
        onPress={() => setOpen((v) => !v)}
        accessibilityRole="button"
        accessibilityLabel={summary}
        aria-expanded={empty ? undefined : shown}
        aria-disabled={empty}
        style={st.line}
        testID="tool-nextcloud-toggle"
      >
        <Icon name={kindIcon(data.kind)} size={16} color={colors.mutedFg} />
        <Text variant="small" numberOfLines={1} style={st.grow} testID="tool-nextcloud-summary">
          {summary}
        </Text>
        {empty ? null : <Icon name={shown ? "chevronUp" : "chevronDown"} size={16} color={colors.mutedFg} />}
      </Pressable>
      {shown ? (
        <>
          <CardDivider />
          <View testID="tool-nextcloud-rows">
            {data.items.map((entry, index) => (
              // Two occurrences of one series share a title; the list is fixed once the call has ended.
              <View key={index}>
                {index > 0 ? <CardDivider /> : null}
                <Row entry={entry} testID={`tool-nextcloud-row-${index}`} />
              </View>
            ))}
          </View>
        </>
      ) : null}
    </CardFrame>
  );
}

const useStyles = makeStyles(() => ({
  line: { flexDirection: "row", alignItems: "center", gap: space[2], minHeight: 44, paddingHorizontal: space[4], paddingVertical: space[2] },
  grow: { flex: 1, minWidth: 0 },
  open: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 32 },
  row: { paddingHorizontal: space[4], paddingVertical: space[2], gap: 2, minWidth: 0 },
  meta: { flexDirection: "row", flexWrap: "wrap", columnGap: space[2] },
  when: { fontVariant: ["tabular-nums"] },
  where: { flexShrink: 1 },
}));
