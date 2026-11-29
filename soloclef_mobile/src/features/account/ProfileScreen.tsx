// More → Profile (the web's User settings → Profile): the picture, the
// display name (PATCH /users/me), the email (read-only), Password (its own
// page, ChangePasswordScreen.tsx: security changes happen in the app, never
// on the website), and Delete account, which Apple requires inside the app.
// Deleting is confirmed on a sheet by typing DELETE (DeleteAccountSheet.tsx).
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState } from "react";
import { TextInput, View } from "react-native";

import { errorMessage } from "../../lib/api/errors";
import { backend } from "../../lib/api/instance";
import { ME_KEY } from "../../lib/api/queryKeys";
import { Button } from "../../ui/Button";
import { Header } from "../../ui/Header";
import { KeyboardScroll } from "../../ui/KeyboardRoom";
import { Screen } from "../../ui/Screen";
import { Text } from "../../ui/Text";
import { useToast } from "../../ui/Toast";
import { makeStyles, useTheme } from "../../ui/theme/ThemeProvider";
import { gutter, MAX_FONT_SCALE, radius, space, type } from "../../ui/theme/tokens";
import { useColumn } from "../../ui/layout/useWide";
import { openSheet } from "../sheets/catalog";
import { useMe } from "../settings/account";
import { Avatar } from "./Avatar";

/** A display name is at most 100 characters (the web's field). docs/limits.md, "Account". */
export const DISPLAY_NAME_MAX = 100;

export function ProfileScreen() {
  const st = useStyles();
  const column = useColumn();
  const { colors, scheme } = useTheme();
  const toast = useToast();
  const queryClient = useQueryClient();
  const me = useMe();
  // null until the person types: the box shows the server's name until then, with no effect copying it over.
  const [edited, setName] = useState<string | null>(null);
  const name = edited ?? me.data?.display_name ?? "";

  const save = useMutation({
    mutationFn: (displayName: string) => backend.patch("/users/me", {}, { display_name: displayName.trim() || null }),
    onSuccess: (user) => {
      queryClient.setQueryData(ME_KEY, user);
      setName(null);
      toast("Profile saved");
    },
    onError: (e) => toast(errorMessage(e, "Couldn't save your profile. Try again."), { error: true }),
  });

  const changed = !!me.data && name.trim() !== (me.data.display_name ?? "");
  const field = [st.input, { color: colors.fg, borderColor: colors.input, backgroundColor: colors.bg }];

  return (
    <Screen edges={["top", "bottom", "left", "right"]} testID="screen-you-profile">
      <Header title="Profile" />
      <KeyboardScroll contentContainerStyle={[st.body, column]}>
        {me.data ? (
          <>
            <View style={st.avatarRow}>
              <Avatar email={me.data.email} url={me.data.avatar_url} size={64} testID="profile-avatar" />
              <View style={st.avatarText}>
                <Text variant="subheading" numberOfLines={1} testID="profile-heading">
                  {me.data.display_name || me.data.email.split("@")[0]}
                </Text>
                <Text variant="small" tone="muted" numberOfLines={1}>
                  {me.data.avatar_url ? "Your picture comes from your sign-in" : "Your initials, on a colour from your email"}
                </Text>
              </View>
            </View>

            <Text variant="label">Display name</Text>
            <TextInput
              testID="profile-display-name"
              value={name}
              onChangeText={setName}
              maxLength={DISPLAY_NAME_MAX}
              placeholder={me.data.email.split("@")[0]}
              placeholderTextColor={colors.mutedFg}
              autoComplete="name"
              autoCapitalize="words"
              keyboardAppearance={scheme}
              maxFontSizeMultiplier={MAX_FONT_SCALE}
              accessibilityLabel="Display name"
              style={field}
            />
            <Text variant="caption" tone="muted">
              This is how your name appears across the app.
            </Text>

            <Text variant="label">Email</Text>
            <View style={[st.input, st.readOnly, { borderColor: colors.input, backgroundColor: colors.muted }]} accessibilityLabel={`Email, ${me.data.email}`}>
              <Text tone="muted" numberOfLines={1} testID="profile-email">
                {me.data.email}
              </Text>
            </View>

            <Button label="Save changes" disabled={!changed} busy={save.isPending} onPress={() => save.mutate(name)} testID="profile-save" />

            <View style={st.section}>
              <Text variant="label" accessibilityRole="header">
                Password
              </Text>
              <Text variant="small" tone="muted">
                Change it here; your other devices are signed out when you do.
              </Text>
              <Button label="Change password" kind="secondary" icon="lock" onPress={() => router.push("/you/password")} testID="profile-password" />
            </View>

            <View style={[st.danger, { borderColor: colors.dangerText }]}>
              <Text variant="label" accessibilityRole="header">
                Delete account
              </Text>
              <Text variant="small" tone="muted">
                Deleting your account is immediate and cannot be undone.
              </Text>
              <Button label="Delete account" kind="destructive" feelAs="delete" onPress={() => openSheet("delete-account")} testID="profile-delete" />
            </View>
          </>
        ) : me.error ? (
          <View style={st.block}>
            <Text tone="danger" accessibilityRole="alert" testID="profile-error">
              {errorMessage(me.error, "Couldn't load your profile.")}
            </Text>
            <Button label="Try again" kind="secondary" icon="refresh" onPress={() => void me.refetch()} testID="profile-retry" />
          </View>
        ) : null}
      </KeyboardScroll>
    </Screen>
  );
}

const useStyles = makeStyles(() => ({
  body: { padding: gutter, gap: space[3], paddingBottom: space[8] },
  avatarRow: { flexDirection: "row", alignItems: "center", gap: space[4], paddingBottom: space[2] },
  avatarText: { flex: 1, minWidth: 0, gap: 2 },
  input: { ...type.body, minHeight: 48, borderRadius: radius.md, borderWidth: 1, paddingHorizontal: space[3] },
  readOnly: { justifyContent: "center" },
  section: { marginTop: space[6], gap: space[3] },
  danger: { marginTop: space[6], borderWidth: 1, borderRadius: radius.md, padding: space[4], gap: space[3] },
  block: { gap: space[3] },
}));
