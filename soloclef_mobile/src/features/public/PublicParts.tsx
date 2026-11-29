// What the public output page draws besides the output itself
// (PublicOutputScreen.tsx): the unavailable page and the "Shared read-only"
// line, as the website's public page draws them
// (features/public-sharing/ui).
import { View } from "react-native";

import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { Text } from "../../ui/Text";
import { makeStyles, useTheme } from "../../ui/theme/ThemeProvider";
import { gutter, space } from "../../ui/theme/tokens";
import { sharedNotice, UNAVAILABLE, type PublicLinkFailure } from "./publicApi";

/** The page a public link shows when it has expired, was revoked, or could not load (the web's PublicLinkUnavailable). */
export function PublicUnavailable({ reason, onRetry }: { reason: PublicLinkFailure; onRetry?: () => void }) {
  const st = useStyles();
  const { colors } = useTheme();
  const words = UNAVAILABLE[reason];
  return (
    <View style={st.unavailable} testID={`public-unavailable-${reason}`}>
      <View style={st.badge}>
        <Icon name={reason === "expired" ? "clock" : "unlink"} size={28} color={colors.mutedFg} />
      </View>
      <Text variant="heading" accessibilityRole="header" style={st.center}>
        {words.title}
      </Text>
      <Text tone="muted" style={st.center}>
        {words.body}
      </Text>
      {reason === "error" && onRetry ? <Button kind="secondary" label="Try again" onPress={onRetry} testID="public-retry" /> : null}
    </View>
  );
}

/** "Shared read-only · expires 2 October 2026". */
export function SharedNotice({ expiresAt }: { expiresAt: string | null | undefined }) {
  return (
    <Text variant="caption" tone="muted" testID="shared-notice">
      {sharedNotice(expiresAt)}
    </Text>
  );
}

const useStyles = makeStyles((c) => ({
  unavailable: { flex: 1, alignItems: "center", justifyContent: "center", gap: space[4], paddingHorizontal: gutter },
  badge: { width: 64, height: 64, borderRadius: 32, alignItems: "center", justifyContent: "center", backgroundColor: c.muted },
  center: { textAlign: "center", maxWidth: 420 },
}));
