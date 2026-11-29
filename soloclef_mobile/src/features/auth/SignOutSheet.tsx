// The Sign-out sheet (plan §4.4, decision 6): Sign out of this phone (the
// default); on Android, Also sign out of the server's single sign-on, by the
// name the server gives it (Chrome keeps its cookie); on iPhone that option is
// hidden, with one line saying why; neither when the server has none; and
// Sign out everywhere, confirmed on a page of this sheet. Changes not yet
// sent are warned about first. The sign-out runs once the sheet has gone.
import { useState } from "react";
import { Platform, Switch, View } from "react-native";

import { useServerUrl } from "../../lib/api/server";
import { pending } from "../../lib/outbox/outbox";
import { Button } from "../../ui/Button";
import type { SheetContentProps } from "../../ui/sheets/SheetHost";
import { SheetHeader } from "../../ui/sheets/Sheet";
import { useSheetPages } from "../../ui/sheets/SheetPages";
import { Text } from "../../ui/Text";
import { useToast } from "../../ui/Toast";
import { makeStyles, useTheme } from "../../ui/theme/ThemeProvider";
import { space } from "../../ui/theme/tokens";
import { SSO_SIGN_OUT_OFFERED, useSession, type SignOutOptions } from "./session";
import { fetchSignInOptions } from "../server/serverCheck";
import { useSignInOptions } from "./signInOptions";

export function SignOutSheet({ close }: SheetContentProps) {
  const st = useStyles();
  const { colors } = useTheme();
  const { signOut } = useSession();
  const toast = useToast();
  const pages = useSheetPages<"choose" | "everywhere">("choose");
  const [sso, setSso] = useState(false);
  const unsent = pending();
  // The provider's name as the server gives it: what it said last (kept from the sign-in screen), or the
  // generic name while it never has, drawn at once and changed in place when it answers. The row goes only
  // once the server has said it has no single sign-on, so it never pops in.
  const provider = useSignInOptions(useServerUrl(), fetchSignInOptions).sso?.name ?? null;

  const go = (options: SignOutOptions) =>
    close(() => {
      signOut(options).catch((e: unknown) => toast(e instanceof Error && e.message ? e.message : "Couldn't sign out everywhere. Try again.", { error: true }));
    });

  if (pages.page === "everywhere") {
    return (
      <View>
        <SheetHeader title="Sign out everywhere" onBack={pages.back} onClose={() => close()} testID="sign-out-everywhere" />
        <View style={st.body}>
          <Text>This signs your account out of every phone, browser and app, this one included. Each will ask you to sign in again.</Text>
          <Button label="Sign out everywhere" kind="destructive" feelAs="delete" onPress={() => go({ everywhere: true, sso })} testID="sign-out-everywhere-confirm" />
          <Button label="Cancel" kind="ghost" onPress={pages.back} testID="sign-out-everywhere-cancel" />
        </View>
      </View>
    );
  }

  return (
    <View>
      <SheetHeader title="Sign out" onClose={() => close()} testID="sign-out" />
      <View style={st.body}>
        {unsent > 0 ? (
          <View style={[st.warning, { borderColor: colors.warningText }]} testID="sign-out-unsent" accessibilityRole="alert">
            <Text variant="small" tone="warning">
              {unsent === 1 ? "1 change hasn't" : `${unsent} changes haven't`} reached the server yet. Signing out deletes {unsent === 1 ? "it" : "them"}.
            </Text>
          </View>
        ) : null}
        {!provider ? null : SSO_SIGN_OUT_OFFERED ? (
          <View style={st.option}>
            <Text style={st.optionText}>{`Also sign out of ${provider}`}</Text>
            <Switch value={sso} onValueChange={setSso} testID="sign-out-sso" accessibilityLabel={`Also sign out of ${provider}`} />
          </View>
        ) : (
          <Text variant="small" tone="muted" testID="sign-out-sso-note">
            {`${Platform.OS === "ios" ? "This iPhone" : "This device"} keeps no ${provider} session: you signed in through a private browser sheet.`}
          </Text>
        )}
        <Button label="Sign out of this phone" kind="primary" icon="signOut" onPress={() => go({ sso })} testID="sign-out-this-phone" />
        <Button label="Sign out everywhere…" kind="outline" onPress={() => pages.push("everywhere")} testID="sign-out-everywhere-open" />
      </View>
    </View>
  );
}

const useStyles = makeStyles(() => ({
  body: { padding: space[4], gap: space[3] },
  warning: { borderWidth: 1, borderRadius: 10, padding: space[3] },
  option: { flexDirection: "row", alignItems: "center", gap: space[3], minHeight: 44 },
  optionText: { flex: 1 },
}));
