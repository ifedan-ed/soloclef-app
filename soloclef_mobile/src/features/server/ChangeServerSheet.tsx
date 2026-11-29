// Change server (the sign-in screen, and More → This phone → Server): the
// address of the Soloclef server to use instead, checked before anything
// changes (serverCheck.ts: reachable, and a Soloclef server), or Use the
// default server. When something would be lost (signed in, changes not yet
// sent, changes kept from a forced sign-out) a second page says what and
// asks; otherwise the server changes as soon as the sheet has gone. The
// change itself is changeServer.ts, through the session.
//
// Closed while it checks (the X, the backdrop, Android's back: closing stays
// possible), the sheet changes nothing when the answer comes: the person
// chose to stay, and may already be signing in to the server in use
// (ui/sheets/useSheetOpen.ts). lib/api/client.ts and sso.ts drop a sign-in
// whose server changed anyway, so no server's credentials reach another.
// What the checked server said about signing in is kept only once the person
// changes to it (so its sign-in screen draws at once with it): a server
// checked and then not chosen (the sheet closed, or Cancel on the second
// page) leaves nothing on the phone.
import { useState } from "react";
import { View } from "react-native";

import { defaultServerUrl, isDefaultServer, serverHost, serverUrl, useServerUrl } from "../../lib/api/server";
import { heldWords, useHeld } from "../../lib/outbox/held";
import { pending } from "../../lib/outbox/outbox";
import { Button } from "../../ui/Button";
import { Field } from "../../ui/Field";
import { Notice } from "../../ui/Notice";
import type { SheetContentProps } from "../../ui/sheets/SheetHost";
import { SheetHeader } from "../../ui/sheets/Sheet";
import { useSheetPages } from "../../ui/sheets/SheetPages";
import { useSheetOpen } from "../../ui/sheets/useSheetOpen";
import { Text } from "../../ui/Text";
import { useToast } from "../../ui/Toast";
import { makeStyles } from "../../ui/theme/ThemeProvider";
import { space } from "../../ui/theme/tokens";
import { forgetSignInOptions, keepSignInOptions, type SignInOptions } from "../auth/signInOptions";
import { useSession } from "../auth/session";
import { normaliseAddress } from "./address";
import { checkServer } from "./serverCheck";

export function ChangeServerSheet({ close }: SheetContentProps) {
  const st = useStyles();
  const toast = useToast();
  const { signedIn, changeServer } = useSession();
  const current = useServerUrl();
  const { held } = useHeld();
  const pages = useSheetPages<"enter" | "confirm">("enter");
  const stillOpen = useSheetOpen();
  const [address, setAddress] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  // The server to change to: an https origin, or null for the default; with what its check said about signing in.
  const [target, setTarget] = useState<{ url: string | null; host: string; options: SignInOptions | null } | null>(null);
  const unsent = pending();
  const currentHost = serverHost(current);
  const defaultHost = serverHost(defaultServerUrl());

  // The change, once the sheet has gone. Only now are the chosen server's sign-in options kept (the change
  // keeps them: changeServer.ts forgets every other server's), so its sign-in screen draws at once with them.
  const go = (url: string | null, options: SignInOptions | null) =>
    close(() => {
      const kept = url && options ? keepSignInOptions(url, options).catch(() => {}) : null;
      changeServer(url).catch(() => {
        // Not changed: nothing kept of a server not in use.
        void Promise.resolve(kept)
          .then(() => forgetSignInOptions(serverUrl()))
          .catch(() => {});
        toast("Couldn't change the server. Try again.", { error: true });
      });
    });

  // Signed in, or holding changes for the old server: say what goes, and ask. Otherwise change at once.
  const choose = (url: string | null, host: string, options: SignInOptions | null = null) => {
    setTarget({ url, host, options });
    if (signedIn || unsent > 0 || held) pages.push("confirm");
    else go(url, options);
  };

  const check = async () => {
    const address_ = normaliseAddress(address);
    if (!address_.ok) {
      setProblem(address_.problem);
      return;
    }
    if (address_.url === current) {
      setProblem(`The app signs in to ${address_.host} already.`);
      return;
    }
    // The default server is known: no check, as for every install that never chose.
    if (isDefaultServer(address_.url)) {
      setProblem(null);
      choose(null, address_.host);
      return;
    }
    setChecking(true);
    setProblem(null);
    const result = await checkServer(address_.url);
    // Closed meanwhile: nothing changes, and nothing is kept of a server nobody chose.
    if (!stillOpen()) return;
    setChecking(false);
    if (!result.ok) {
      setProblem(result.message);
      return;
    }
    // What it just said is kept only if the person goes on to change to it (go).
    choose(address_.url, address_.host, result.options);
  };

  if (pages.page === "confirm" && target) {
    return (
      <View>
        <SheetHeader title="Change server" onBack={pages.back} onClose={() => close()} testID="server-confirm" />
        <View style={st.body}>
          <Text testID="server-confirm-text">
            {signedIn
              ? `Changing to ${target.host} signs you out of ${currentHost} on this phone, and deletes what the app keeps from it: the saved lists, offline files and drafts.`
              : `Changing to ${target.host} deletes what the app keeps from ${currentHost}.`}
          </Text>
          {unsent > 0 ? (
            <Notice kind="warning" testID="server-confirm-unsent">
              {`${unsent === 1 ? "1 change hasn't" : `${unsent} changes haven't`} reached ${currentHost} yet. Changing server deletes ${unsent === 1 ? "it" : "them"}.`}
            </Notice>
          ) : null}
          {held ? (
            <Notice kind="warning" testID="server-confirm-held">
              {`${heldWords(held)} made offline for ${currentHost} will be deleted, unsent.`}
            </Notice>
          ) : null}
          <Button label={signedIn ? "Sign out and change server" : "Change server"} kind="destructive" feelAs="delete" onPress={() => go(target.url, target.options)} testID="server-confirm-change" />
          <Button label="Cancel" kind="ghost" onPress={pages.back} testID="server-confirm-cancel" />
        </View>
      </View>
    );
  }

  return (
    <View>
      <SheetHeader title="Change server" onClose={() => close()} testID="server" />
      <View style={st.body}>
        <Text variant="small" tone="muted" testID="server-now">
          {`The app signs in to ${currentHost}. To use another Soloclef server, such as your own, enter its address.`}
        </Text>
        <Field
          label="Server address"
          value={address}
          onChangeText={(text) => {
            setAddress(text);
            setProblem(null);
          }}
          placeholder="notes.example.org"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="off"
          keyboardType="url"
          textContentType="URL"
          returnKeyType="go"
          onSubmitEditing={() => void check()}
          editable={!checking}
          // Said under the field, and to a screen reader as it appears (server-address-error).
          error={problem}
          testID="server-address"
        />
        <Button label={checking ? "Checking…" : "Continue"} busy={checking} disabled={checking || !address.trim()} onPress={() => void check()} testID="server-continue" />
        {isDefaultServer(current) ? null : (
          <Button label={`Use the default server (${defaultHost})`} kind="outline" disabled={checking} onPress={() => choose(null, defaultHost)} testID="server-use-default" />
        )}
        <Button label="Cancel" kind="ghost" disabled={checking} onPress={() => close()} testID="server-cancel" />
      </View>
    </View>
  );
}

const useStyles = makeStyles(() => ({
  body: { padding: space[4], gap: space[3] },
}));
