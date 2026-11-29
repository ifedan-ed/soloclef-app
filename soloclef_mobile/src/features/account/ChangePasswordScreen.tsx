// More → Profile → Password: change the account's password here, in the app.
// The owner's rule (2026-11-12): account security changes happen in the
// app, never by sending the person to the website, because a phone that
// stays signed in is at least as secure as a browser.
//
// An account with a password gives the current one. An account first made
// through single sign-on has none (GET /auth/password says which), and sets
// its first one after the server has seen the provider prove the person in
// the last ten minutes: when it asks (CHANGE_PASSWORD_CONFIRM_SSO), the
// provider's sheet opens and confirms this phone's own sign-in (sso.ts,
// confirmWithSso), then the password is sent again. Nothing signs this phone
// out; every other device of the account is signed out by the server, and
// the toast says how many.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState } from "react";
import { View } from "react-native";

import { errorMessage } from "../../lib/api/errors";
import { backend } from "../../lib/api/instance";
import { accountKey } from "../../lib/api/queryKeys";
import { useServerUrl } from "../../lib/api/server";
import { Button } from "../../ui/Button";
import { Header } from "../../ui/Header";
import { KeyboardScroll } from "../../ui/KeyboardRoom";
import { Notice } from "../../ui/Notice";
import { Screen } from "../../ui/Screen";
import { Text } from "../../ui/Text";
import { TextField } from "../../ui/TextField";
import { useToast } from "../../ui/Toast";
import { makeStyles } from "../../ui/theme/ThemeProvider";
import { gutter, space } from "../../ui/theme/tokens";
import { useColumn } from "../../ui/layout/useWide";
import { useDelayedFlag } from "../../ui/useDelayedFlag";
import { confirmWithSso } from "../auth/sso";
import { useSignInOptions } from "../auth/signInOptions";
import { fetchSignInOptions } from "../server/serverCheck";
import { useMe } from "../settings/account";
import { changedToast, changeRefusal, needsSsoConfirmation, newPasswordProblem, PASSWORD_MAX, PASSWORD_MIN } from "./password";

export function ChangePasswordScreen() {
  const st = useStyles();
  const column = useColumn();
  const toast = useToast();
  const queryClient = useQueryClient();
  const me = useMe();
  const accountId = me.data?.id;
  // The provider's own name ("Danvics SSO"), as the sign-in screen words it; "single sign-on" until known.
  const provider = useSignInOptions(useServerUrl(), fetchSignInOptions).sso?.name ?? "single sign-on";
  const stateKey = accountKey(accountId ?? "-", "password-state");
  // Read fresh each time and never kept: it decides whether the current password is asked for.
  const state = useQuery({ queryKey: stateKey, queryFn: () => backend.get("/auth/password"), enabled: !!accountId, meta: { noPersist: true } });
  const hasPassword = state.data?.has_password;

  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [problem, setProblem] = useState<string | null>(null);

  const send = () => backend.post("/auth/change-password", {}, hasPassword ? { current_password: current, new_password: next } : { new_password: next });

  const save = useMutation({
    mutationFn: async () => {
      try {
        return await send();
      } catch (e) {
        // An account with no password, from a sign-in the provider did not prove a moment ago: confirm
        // this phone's sign-in through the provider (its sheet, opened by this tap), then send again.
        if (!needsSsoConfirmation(e)) throw e;
        if ((await confirmWithSso({ providerName: provider })) === "cancelled") return null;
        return await send();
      }
    },
    onSuccess: (answer) => {
      if (!answer) return; // The person closed the provider's sheet: nothing changed, nothing to say.
      toast(changedToast(!hasPassword, answer.signed_out_sessions));
      // Other devices were signed out, and the account has a password now.
      void queryClient.invalidateQueries({ queryKey: accountKey(accountId ?? "-", "devices") });
      void queryClient.invalidateQueries({ queryKey: stateKey });
      router.back();
    },
    onError: (e) => setProblem(changeRefusal(e) ?? errorMessage(e, "Couldn't change your password. Try again.")),
  });

  const submit = () => {
    if (save.isPending) return;
    const local = hasPassword && !current ? "Enter your current password." : newPasswordProblem(next, again, me.data?.email);
    setProblem(local);
    if (!local) save.mutate();
  };

  const waiting = useDelayedFlag(state.isPending);
  const ready = hasPassword !== undefined;
  const filled = (!hasPassword || !!current) && !!next && !!again;

  return (
    <Screen edges={["top", "bottom", "left", "right"]} testID="screen-you-password">
      <Header title={hasPassword === false ? "Set a password" : "Change password"} />
      <KeyboardScroll contentContainerStyle={[st.body, column]}>
        {state.error ? (
          <View style={st.block}>
            <Text tone="danger" accessibilityRole="alert" testID="password-error">
              {errorMessage(state.error, "Couldn't load your account.")}
            </Text>
            <Button label="Try again" kind="secondary" icon="refresh" onPress={() => void state.refetch()} testID="password-retry" />
          </View>
        ) : !ready ? (
          waiting ? (
            <Text tone="muted" testID="password-loading">
              Loading…
            </Text>
          ) : null
        ) : (
          <>
            {hasPassword ? (
              <Text variant="small" tone="muted">
                Your other devices are signed out when you change it. This phone stays signed in.
              </Text>
            ) : (
              <Notice title="No password yet" testID="password-sso-note">
                {`Your account was made through ${provider}, so it has no password. Set one to sign in with your email too. You may be asked to confirm it's you with ${provider} first.`}
              </Notice>
            )}
            {hasPassword ? (
              <TextField
                label="Current password"
                value={current}
                onChangeText={setCurrent}
                secureTextEntry
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="current-password"
                textContentType="password"
                maxLength={PASSWORD_MAX}
                testID="password-current"
              />
            ) : null}
            <TextField
              label="New password"
              value={next}
              onChangeText={setNext}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="new-password"
              textContentType="newPassword"
              maxLength={PASSWORD_MAX}
              testID="password-new"
            />
            <TextField
              label="New password again"
              value={again}
              onChangeText={setAgain}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="new-password"
              textContentType="newPassword"
              maxLength={PASSWORD_MAX}
              returnKeyType="done"
              onSubmitEditing={submit}
              testID="password-again"
            />
            <Text variant="caption" tone="muted">
              {`At least ${PASSWORD_MIN} characters, and not your email address.`}
            </Text>
            {problem ? (
              <Text tone="danger" accessibilityRole="alert" testID="password-problem">
                {problem}
              </Text>
            ) : null}
            <Button
              label={hasPassword ? "Change password" : "Set password"}
              busy={save.isPending}
              disabled={!filled || save.isPending}
              onPress={submit}
              testID="password-save"
            />
          </>
        )}
      </KeyboardScroll>
    </Screen>
  );
}

const useStyles = makeStyles(() => ({
  body: { padding: gutter, gap: space[3], paddingBottom: space[8] },
  block: { gap: space[3] },
}));
