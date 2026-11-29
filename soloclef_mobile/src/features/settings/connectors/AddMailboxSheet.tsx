// Adding a mailbox (the website's Add mailbox dialog): the kind first, JMAP
// or IMAP, then that kind's fields. JMAP: email address, the server's https
// address (a bare host is enough, as on the website) and an app password;
// IMAP: host, port, TLS, username and app password, with Test before Save (the server checks the settings without
// keeping them). The server address is never guessed from the email
// address: a person types the one their provider gives. The password never
// touches the phone's storage; the server seals it the moment it arrives.
import { useState } from "react";
import { ScrollView, View } from "react-native";

import { errorMessage } from "../../../lib/api/errors";
import { Button } from "../../../ui/Button";
import { Field } from "../../../ui/Field";
import { Notice } from "../../../ui/Notice";
import { Segmented } from "../../../ui/Segmented";
import type { SheetContentProps } from "../../../ui/sheets/SheetHost";
import { SheetHeader } from "../../../ui/sheets/Sheet";
import { SwitchRow } from "../../../ui/SwitchRow";
import { Text } from "../../../ui/Text";
import { makeStyles } from "../../../ui/theme/ThemeProvider";
import { space } from "../../../ui/theme/tokens";
import { settingsApi } from "../api";
import { useAction } from "../useAction";
import { IMAP_DEFAULT_PORT, imapPayload, JMAP_SERVER_PROBLEM, jmapPayload, jmapServerAddress, type ImapForm, type JmapForm } from "./mailboxes";

type Kind = "jmap" | "imap";

export function AddMailboxSheet({ close }: SheetContentProps<object>) {
  const st = useStyles();
  const [kind, setKind] = useState<Kind>("jmap");
  return (
    <View style={st.sheet}>
      <SheetHeader title="Add mailbox" onClose={() => close()} testID="add-mailbox" />
      <ScrollView style={st.scroll} contentContainerStyle={st.body} keyboardShouldPersistTaps="handled">
        <Segmented
          label="Server type"
          value={kind}
          onChange={setKind}
          options={[
            { value: "jmap", label: "JMAP", testID: "add-mailbox-kind-jmap" },
            { value: "imap", label: "IMAP", testID: "add-mailbox-kind-imap" },
          ]}
          testID="add-mailbox-kind"
        />
        {kind === "jmap" ? <JmapFields close={close} /> : <ImapFields close={close} />}
      </ScrollView>
    </View>
  );
}

function JmapFields({ close }: { close: () => void }) {
  const st = useStyles();
  const [form, setForm] = useState<JmapForm>({ label: "", server_url: "", username: "", app_password: "" });
  const set = <K extends keyof JmapForm>(key: K, value: JmapForm[K]) => setForm((prev) => ({ ...prev, [key]: value }));
  const payload = jmapPayload(form);
  // Said as soon as something is typed that is not a server address, so a
  // Connect that stays off always has its reason on the screen.
  const serverProblem = form.server_url.trim() && jmapServerAddress(form.server_url) === null ? JMAP_SERVER_PROBLEM : null;
  // Connecting signs in first: the server keeps nothing that did not, so Save is also the test.
  const save = useAction(() => settingsApi.addJmapAccount(payload!), { done: (r) => `${r.label} connected`, failed: "Couldn't add this mailbox. Check the details and try again.", refresh: [["jmap-accounts"]] });
  return (
    <>
      <Field label="Email address" placeholder="you@example.com" value={form.username} onChangeText={(v) => set("username", v)} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" textContentType="username" testID="add-mailbox-jmap-username" />
      <Field label="Server address" placeholder="mail.example.org" value={form.server_url} onChangeText={(v) => set("server_url", v)} error={serverProblem} autoCapitalize="none" autoCorrect={false} keyboardType="url" testID="add-mailbox-jmap-server" />
      <Field label="App password" value={form.app_password} onChangeText={(v) => set("app_password", v)} secureTextEntry autoCapitalize="none" autoCorrect={false} textContentType="password" testID="add-mailbox-jmap-password" />
      <Field label="Name" optional placeholder="Work" value={form.label} onChangeText={(v) => set("label", v)} testID="add-mailbox-jmap-label" />
      {save.error ? (
        <Notice kind="error" testID="add-mailbox-error">
          <Text variant="small" tone="danger">
            {save.error}
          </Text>
        </Notice>
      ) : null}
      <View style={st.row}>
        <Button small label="Connect" busy={save.busy} disabled={!payload} onPress={() => void save.run().then((r) => r !== undefined && close())} testID="add-mailbox-save" />
        <Button small kind="ghost" label="Cancel" disabled={save.busy} onPress={() => close()} testID="add-mailbox-cancel" />
      </View>
    </>
  );
}

function ImapFields({ close }: { close: () => void }) {
  const st = useStyles();
  const [form, setForm] = useState<ImapForm>({ label: "", host: "", port: IMAP_DEFAULT_PORT, use_tls: true, username: "", app_password: "" });
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<{ ok: true; folders: number } | { ok: false; message: string } | null>(null);
  const set = <K extends keyof ImapForm>(key: K, value: ImapForm[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setResult(null);
  };
  const payload = imapPayload(form);
  const test = async () => {
    if (!payload) return;
    setTesting(true);
    setResult(null);
    try {
      const r = await settingsApi.testEmailSettings(payload);
      setResult(r.status === "ok" ? { ok: true, folders: r.folder_count ?? 0 } : { ok: false, message: r.message ?? "" });
    } catch (e) {
      setResult({ ok: false, message: errorMessage(e, "") });
    } finally {
      setTesting(false);
    }
  };
  const save = useAction(() => settingsApi.addEmailAccount(payload!), { done: (r) => `${r.label} connected`, failed: "Couldn't add this mailbox. Check the details and try again.", refresh: [["email-accounts"], ["connectors"]] });
  return (
    <>
      <Field label="Email address" placeholder="you@example.com" value={form.username} onChangeText={(v) => set("username", v)} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" textContentType="username" testID="add-mailbox-imap-username" />
      <Field label="IMAP host" placeholder="imap.example.com" value={form.host} onChangeText={(v) => set("host", v)} autoCapitalize="none" autoCorrect={false} keyboardType="url" testID="add-mailbox-imap-host" />
      <Field label="Port" value={form.port} onChangeText={(v) => set("port", v)} keyboardType="number-pad" inputMode="numeric" testID="add-mailbox-imap-port" />
      <SwitchRow label="TLS" value={form.use_tls} onChange={(v) => set("use_tls", v)} testID="add-mailbox-imap-tls" />
      <Field label="App password" value={form.app_password} onChangeText={(v) => set("app_password", v)} secureTextEntry autoCapitalize="none" autoCorrect={false} textContentType="password" testID="add-mailbox-imap-password" />
      <Field label="Name" optional placeholder="Work" value={form.label} onChangeText={(v) => set("label", v)} testID="add-mailbox-imap-label" />
      {result ? (
        <Notice kind={result.ok ? "success" : "error"} testID="add-mailbox-result">
          <Text variant="small" tone={result.ok ? "success" : "danger"}>
            {result.ok ? `Working · ${result.folders} ${result.folders === 1 ? "folder" : "folders"}` : result.message || "Couldn't sign in"}
          </Text>
        </Notice>
      ) : null}
      <View style={st.row}>
        <Button small kind="outline" label="Test" busy={testing} disabled={!payload || save.busy} onPress={() => void test()} testID="add-mailbox-test" />
        <Button small label="Save" busy={save.busy} disabled={!payload || testing} onPress={() => void save.run().then((r) => r !== undefined && close())} testID="add-mailbox-save" />
        <Button small kind="ghost" label="Cancel" disabled={save.busy} onPress={() => close()} testID="add-mailbox-cancel" />
      </View>
    </>
  );
}

const useStyles = makeStyles(() => ({
  // A form taller than the sheet scrolls inside it, its last buttons reachable (GenerateSheet's way).
  sheet: { maxHeight: "100%", flexShrink: 1 },
  scroll: { flexGrow: 0, flexShrink: 1 },
  body: { padding: space[4], gap: space[3] },
  row: { flexDirection: "row", gap: space[2], flexWrap: "wrap" },
}));
