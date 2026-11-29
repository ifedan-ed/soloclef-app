// What a citation of a source with no address says when tapped: an email the
// assistant read in the person's mailbox, or a connected app's answer
// (lib/render/addresslessSource.ts). There is nothing to open, so the sheet
// shows the label the server wrote (sender, subject and day for an email)
// and where it came from, in the web chip's words (SOURCE_WHERE). A sheet and
// not a system alert, as every message of the app is (plan §3.6); a short one,
// since it holds two lines.
import { View } from "react-native";

import { SOURCE_WHERE } from "../../lib/render/citations";
import type { SourceCitationToken } from "../../lib/render/addresslessSource";
import { Icon } from "../../ui/Icon";
import type { SheetContentProps } from "../../ui/sheets/SheetHost";
import { SheetHeader } from "../../ui/sheets/Sheet";
import { Text } from "../../ui/Text";
import { makeStyles, useTheme } from "../../ui/theme/ThemeProvider";
import { space } from "../../ui/theme/tokens";

export type CitedSourceProps = { token: SourceCitationToken; number?: number };

export function CitedSourceSheet({ props, close }: SheetContentProps<CitedSourceProps>) {
  const st = useStyles();
  const { colors } = useTheme();
  const { token, number } = props;
  return (
    <View>
      <SheetHeader title={number === undefined ? "Source" : `Source ${number}`} onClose={() => close()} testID="cited-source" />
      <View style={st.body}>
        <View style={st.where}>
          <Icon name={token.source === "mail" ? "mail" : "connector"} size={14} color={colors.mutedFg} />
          <Text tone="muted" testID="cited-source-where">
            {SOURCE_WHERE[token.source]}
          </Text>
        </View>
        {/* Selectable: an address or a subject is something a person may want to copy. */}
        <Text selectable testID="cited-source-label">
          {token.label}
        </Text>
      </View>
    </View>
  );
}

const useStyles = makeStyles(() => ({
  body: { padding: space[4], gap: space[2] },
  where: { flexDirection: "row", alignItems: "center", gap: space[2] },
}));
