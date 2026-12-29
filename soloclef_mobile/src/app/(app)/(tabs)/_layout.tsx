// The five tabs (plan §1): Notebooks | Notes | Automations | Inbox | More,
// the Inbox with its unread badge (read every 30 s, features/inbox/inboxQueries.ts),
// drawn by expo-router's JS tabs as in PedsHub Tools. The tab bar goes while
// the keyboard is up (tabBarHideOnKeyboard): a tab's page in a KeyboardRoom
// (React Native's KeyboardAvoidingView, ui/KeyboardRoom.tsx) grows into the
// bar's place and ends on the keyboard; a drag of its list puts the keyboard
// away, and the bar comes back.
//
// The badge is worked out apart from the bar (features/inbox/InboxBadge.tsx,
// inside a Degrade): whatever happens to it, the tabs are drawn, at worst
// without a number (docs/data.md, "Layouts degrade"). On 2026-11-13 the
// number was read here, threw on an answer without `announcements`, and
// every launch showed this layout's error screen instead of the tabs.
import { Tabs } from "expo-router/js-tabs";
import { useCallback, useState } from "react";
import { Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { InboxBadge } from "@/features/inbox/InboxBadge";
import { useAccountScope } from "@/features/settings/account";
import { Degrade } from "@/ui/Degrade";
import { ICONS, type IconName } from "@/ui/icons";
import { useTheme } from "@/ui/theme/ThemeProvider";

export { ErrorBoundary } from "@/ui/ScreenError";

const TABS: [name: string, title: string, icon: IconName][] = [
  ["index", "Notebooks", "notebooks"],
  ["notes", "Notes", "notes"],
  ["automations", "Automations", "automations"],
  ["inbox", "Inbox", "inbox"],
  ["more", "More", "more"],
];

export default function TabsLayout() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { accountId } = useAccountScope();
  const [unread, setUnread] = useState<number | null>(null);
  const noBadge = useCallback(() => setUnread(null), []);
  return (
    <>
      <Degrade name="inbox-badge" onFailed={noBadge} resetKey={accountId}>
        <InboxBadge onCount={setUnread} />
      </Degrade>
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarHideOnKeyboard: true,
          tabBarActiveTintColor: colors.fg,
          tabBarInactiveTintColor: colors.mutedFg,
          // The browser build (tests and screenshots only) clips a one-line label to
          // its box, which the 49-pt bar leaves 10 px tall under its 28-pt icon; a
          // phone draws the label past it. 6 px more there.
          // Each side its own: the bar takes the wider one off both, and a closed iPhone Duo
          // (its clock in a strip down the right) had no room left for the names.
          tabBarStyle: [{ backgroundColor: colors.bg, borderTopColor: colors.border, paddingLeft: insets.left, paddingRight: insets.right }, Platform.OS === "web" && { height: 55 + insets.bottom }],
          tabBarLabelStyle: { fontWeight: "600" },
          tabBarAllowFontScaling: true,
          sceneStyle: { backgroundColor: colors.bg },
        }}
      >
        {TABS.map(([name, title, icon]) => {
          const Glyph = ICONS[icon];
          return (
            <Tabs.Screen
              key={name}
              name={name}
              options={{
                title,
                tabBarButtonTestID: `tab-${name}`,
                tabBarAccessibilityLabel: name === "inbox" && unread ? `${title}, ${unread} unread` : title,
                tabBarBadge: name === "inbox" && unread ? (unread > 99 ? "99+" : unread) : undefined,
                tabBarBadgeStyle: { backgroundColor: colors.destructive, color: colors.destructiveFg, fontSize: 11, fontWeight: "700" },
                tabBarIcon: ({ color }) => <Glyph size={22} color={String(color)} strokeWidth={2} />,
              }}
            />
          );
        })}
      </Tabs>
    </>
  );
}
