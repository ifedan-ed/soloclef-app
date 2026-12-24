// Sign in (plan §4.1), to the server the app is set to (shown at the foot,
// with Change server: features/server): its single sign-on, under the
// server's own words ("Continue with Danvics SSO" on notes.danvics.com), and
// Use a different account; under Other ways to sign in, the password form
// (for App Review and the accounts the single sign-on turns away), Forgot
// password and Request access, each only when the server offers it
// (signInOptions.ts), drawn at once with what it said last (or the guess) and
// changed in place when it answers: the screen never waits for it. After a
// sign-out the screen says so and waits for Sign in again: nothing starts by
// itself.
import * as WebBrowser from "expo-web-browser";
import { useRef, useState, type RefObject } from "react";
import { Image, TextInput, View } from "react-native";

import { ApiError, errorMessage } from "../../lib/api/errors";
import { api } from "../../lib/api/instance";
import { APP_NAME } from "../../lib/appName/appName";
import { discardHeld, heldWords, useHeld } from "../../lib/outbox/held";
import { serverHost, useServerUrl, websiteUrl } from "../../lib/api/server";
import { Button } from "../../ui/Button";
import { KeyboardScroll } from "../../ui/KeyboardRoom";
import { Screen } from "../../ui/Screen";
import { sheets } from "../../ui/sheets/sheetQueue";
import { Text } from "../../ui/Text";
import { makeStyles, useTheme } from "../../ui/theme/ThemeProvider";
import { gutter, MAX_FONT_SCALE, radius, space, type } from "../../ui/theme/tokens";
import { openSheet } from "../sheets/catalog";
import { fetchSignInOptions } from "../server/serverCheck";
import { deviceLabel } from "./deviceLabel";
import { passwordReason } from "./reasons";
import { useSession } from "./session";
import { useSignInOptions } from "./signInOptions";
import { signInWithSso } from "./sso";

/** On an iPad the sign-in options keep a phone's width: at most 440 pt, centred. docs/limits.md, "Interface". */
export const SIGN_IN_MAX_WIDTH = 440;

export function SignInScreen() {
  const st = useStyles();
  const { reason, clearReason } = useSession();
  // The password form with its Sign in button: brought up whole above the keyboard, not just the box being typed in.
  const form = useRef<View>(null);
  return (
    <Screen edges={["top", "bottom", "left", "right"]} testID="screen-signin">
      <KeyboardScroll contentContainerStyle={st.body} keepInView={form}>
        <Image source={require("../../../assets/images/icon.png")} style={st.logo} accessibilityIgnoresInvertColors accessible={false} />
        <Text variant="title" accessibilityRole="header" style={st.name}>
          {APP_NAME}
        </Text>
        {reason === "chosen" ? (
          <View style={st.block} testID="signed-out">
            <Text variant="subheading">You have signed out.</Text>
            <Button label="Sign in again" onPress={clearReason} testID="sign-in-again" />
          </View>
        ) : reason === "deleted" ? (
          <View style={st.block} testID="account-deleted">
            <Text variant="subheading">Your account is being deleted.</Text>
            <Text tone="muted">Everything in it went with it. Nothing of it is left on this phone.</Text>
            <Button label="Sign in with another account" kind="secondary" onPress={clearReason} testID="sign-in-another" />
          </View>
        ) : (
          <SignInOptions ended={reason === "ended"} form={form} />
        )}
      </KeyboardScroll>
    </Screen>
  );
}

/** Changes made offline that the server never got, kept for when their account signs in again (lib/outbox/held.ts). */
function HeldLine() {
  const st = useStyles();
  const { held, lost } = useHeld();
  if (lost && !held) {
    return (
      <Text tone="danger" testID="held-lost">
        {`${heldWords(lost)} made offline couldn't be kept.`}
      </Text>
    );
  }
  if (!held) return null;
  return (
    <View style={st.held} testID="held">
      <Text tone="muted" testID="held-text">
        {`${heldWords(held)} made offline ${held.changes + held.refused + held.drafts === 1 ? "is" : "are"} kept for when the same account signs in again.`}
      </Text>
      <Button
        small
        kind="ghost"
        label="Discard"
        onPress={() => openSheet("confirm", { title: "Discard the changes?", message: `${heldWords(held)} made offline will be deleted from this phone, unsent.`, confirmLabel: "Discard", destructive: true, onConfirm: () => discardHeld(), testID: "held-discard" })}
        testID="held-discard-open"
      />
    </View>
  );
}

function SignInOptions({ ended, form }: { ended: boolean; form: RefObject<View | null> }) {
  const st = useStyles();
  const { colors, scheme } = useTheme();
  const { completeSignIn } = useSession();
  const server = useServerUrl();
  const options = useSignInOptions(server, fetchSignInOptions);
  const [busy, setBusy] = useState<"sso" | "password" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [other, setOther] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const passwordBox = useRef<TextInput>(null);
  const sso = options.sso;

  const signInSso = (chooseAccount: boolean) =>
    sheets.whenClear(async () => {
      setBusy("sso");
      setProblem(null);
      try {
        if ((await signInWithSso({ chooseAccount, providerName: sso?.name })) === "signed-in") completeSignIn();
      } catch (e) {
        setProblem(errorMessage(e, "Sign-in didn't finish. Try again."));
      } finally {
        setBusy(null);
      }
    });

  const withPassword = async () => {
    // Return on the password box calls this too: never a second sign-in while one is on its way.
    if (busy || !email.trim() || !password) return;
    setBusy("password");
    setProblem(null);
    try {
      await api.signInWithPassword(email, password, deviceLabel());
      completeSignIn();
    } catch (e) {
      setProblem(e instanceof ApiError ? passwordReason(e.message, e.status) : errorMessage(e, "Sign-in failed. Try again."));
    } finally {
      setBusy(null);
    }
  };

  const browse = (path: string) => sheets.whenClear(() => void WebBrowser.openBrowserAsync(websiteUrl(path)).catch(() => {}));
  const field = [st.input, { color: colors.fg, borderColor: colors.input, backgroundColor: colors.bg }];
  // With no single sign-on to put first, the password form is the way in and shows at once.
  const showForm = options.password && (other || !sso);

  return (
    <View style={st.block}>
      {ended ? (
        <Text tone="muted" testID="session-ended">
          Your session ended. Sign in again.
        </Text>
      ) : null}
      <HeldLine />
      {/* Drawn at once with what the server said last, or the guess; changed in place when it answers (signInOptions.ts). */}
      {sso ? <Button label={sso.label} icon="key" busy={busy === "sso"} disabled={!!busy} onPress={() => signInSso(false)} testID="sign-in-sso" /> : null}
      {sso ? <Button label="Use a different account" kind="ghost" disabled={!!busy} onPress={() => signInSso(true)} testID="sign-in-sso-other" /> : null}
      {problem ? (
        <Text tone="danger" accessibilityRole="alert" testID="sign-in-problem">
          {problem}
        </Text>
      ) : null}
      {showForm ? (
        <View style={st.block} testID="sign-in-password">
          <View ref={form} style={st.fields}>
            <Text variant="label">Email</Text>
            <TextInput
              testID="sign-in-email"
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="email"
              keyboardType="email-address"
              textContentType="username"
              // Return goes on to the password, keeping the keyboard up (a tap is what brought it up).
              returnKeyType="next"
              submitBehavior="submit"
              onSubmitEditing={() => passwordBox.current?.focus()}
              keyboardAppearance={scheme}
              maxFontSizeMultiplier={MAX_FONT_SCALE}
              accessibilityLabel="Email"
              style={field}
            />
            <Text variant="label">Password</Text>
            <TextInput
              ref={passwordBox}
              testID="sign-in-pass"
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              autoComplete="current-password"
              textContentType="password"
              keyboardAppearance={scheme}
              maxFontSizeMultiplier={MAX_FONT_SCALE}
              accessibilityLabel="Password"
              // Return signs in, as the button does (withPassword does nothing until both are filled).
              returnKeyType="go"
              onSubmitEditing={() => void withPassword()}
              style={field}
            />
            <Button label="Sign in" kind="secondary" busy={busy === "password"} disabled={!!busy || !email.trim() || !password} onPress={withPassword} testID="sign-in-submit" />
          </View>
          {sso ? (
            <Text variant="small" tone="muted" testID="sign-in-sso-password-note">
              {`An account first made through ${sso.name} has no password: use ${sso.name}, then set one in the app under More → Profile.`}
            </Text>
          ) : null}
          {options.forgotPassword ? <Button label="Forgot password" kind="ghost" small onPress={() => browse("/forgot-password")} testID="sign-in-forgot" /> : null}
        </View>
      ) : options.password ? (
        <Button label="Other ways to sign in" kind="ghost" small onPress={() => setOther(true)} testID="sign-in-other" />
      ) : null}
      {options.password ? (
        options.signUp ? (
          <Button label="Create an account" kind="ghost" small onPress={() => browse("/register")} testID="sign-in-create-account" />
        ) : (
          <Button label="Request access" kind="ghost" small onPress={() => browse("/contact")} testID="sign-in-request-access" />
        )
      ) : null}
      {!sso && !options.password ? (
        <Text tone="muted" testID="sign-in-none">
          {`${serverHost(server)} doesn't take sign-ins from the app right now.`}
        </Text>
      ) : null}
      <ServerLine server={server} disabled={!!busy} />
    </View>
  );
}

/** Which server this signs in to, and Change server (features/server/ChangeServerSheet.tsx). */
function ServerLine({ server, disabled }: { server: string; disabled: boolean }) {
  const st = useStyles();
  return (
    <View style={st.server} testID="sign-in-server">
      <Text variant="small" tone="muted" style={st.serverText} testID="sign-in-server-host">
        {`Server: ${serverHost(server)}`}
      </Text>
      <Button label="Change server" kind="ghost" small disabled={disabled} onPress={() => openSheet("change-server")} testID="sign-in-change-server" />
    </View>
  );
}

const useStyles = makeStyles(() => ({
  body: { flexGrow: 1, justifyContent: "center", alignItems: "stretch", padding: gutter + space[2], gap: space[3] },
  logo: { width: 88, height: 88, borderRadius: radius.lg + 4, alignSelf: "center" },
  name: { textAlign: "center" },
  block: { gap: space[3], alignSelf: "center", width: "100%", maxWidth: SIGN_IN_MAX_WIDTH },
  fields: { gap: space[3] },
  held: { gap: space[1], alignItems: "flex-start" },
  input: { ...type.body, minHeight: 48, borderRadius: radius.md, borderWidth: 1, paddingHorizontal: space[3] },
  server: { alignItems: "center", gap: space[1], paddingTop: space[4] },
  serverText: { textAlign: "center" },
}));
