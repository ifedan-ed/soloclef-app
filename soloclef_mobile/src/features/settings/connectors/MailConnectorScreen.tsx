// Mail (the website's Mail connector): every mailbox the person connected,
// whichever way (JMAP, IMAP, or Microsoft's sign-in over IMAP), in one list.
// Each row has its address, a kind tag, its last test, Test and Remove; a
// Microsoft mailbox Microsoft stopped accepting has Reconnect instead of
// Test. Add mailbox opens one sheet where the kind is chosen first
// (AddMailboxSheet). Connect Microsoft goes through the browser hand-off and
// shows only when the server has the Microsoft app set up. The IMAP
// connection's Enabled switch says whether chats and automations may read
// those mailboxes.
import { useState } from "react";
import { View } from "react-native";

import { Button } from "../../../ui/Button";
import { Card, CardActions } from "../../../ui/Card";
import { Pill } from "../../../ui/Pill";
import { Empty } from "../../../ui/Problem";
import { Section } from "../../../ui/Section";
import { Text } from "../../../ui/Text";
import { useToast } from "../../../ui/Toast";
import { makeStyles } from "../../../ui/theme/ThemeProvider";
import { space } from "../../../ui/theme/tokens";
import { openSheet } from "../../sheets/catalog";
import { settingsApi } from "../api";
import { useConnectors, useEmailAccounts, useInvalidateSettings, useJmapAccounts, useMicrosoftMail } from "../queries";
import { connectsNothing, isEnabled } from "../rules";
import { useAction } from "../useAction";
import { SettingsPage } from "../SettingsPage";
import { EnabledSwitch } from "./ConnectorSettings";
import { microsoftOutcomeMessage, runHandoff } from "./handoff";
import { MAILBOX_KIND_LABEL, mailboxes, mailboxStatus, type Mailbox } from "./mailboxes";

export function MailConnectorScreen() {
  const toast = useToast();
  const imap = useEmailAccounts();
  const jmap = useJmapAccounts();
  const connectors = useConnectors();
  const microsoft = useMicrosoftMail();
  const invalidate = useInvalidateSettings();
  const [connecting, setConnecting] = useState<string | null>(null);
  // A server without JMAP mailboxes (an older one answers 404) still lists its IMAP ones: only IMAP's failure is the page's.
  const list = mailboxes(imap.data ?? [], jmap.data ?? []);
  const microsoftConfigured = microsoft.data?.configured === true;
  // The account's one IMAP connection, holding every IMAP mailbox: its Enabled switch.
  const imapConnection = connectors.data?.find((c) => c.connector_type === "EMAIL_IMAP_CONNECTOR" && !connectsNothing(c));

  const connectMicrosoft = async (accountId?: string) => {
    setConnecting(accountId ?? "new");
    try {
      const outcome = await runHandoff("microsoft_mail", { accountId });
      if (outcome.kind === "done") {
        const said = microsoftOutcomeMessage(outcome.status);
        if (said) toast(said.text, { error: said.error });
      }
      void invalidate("email-accounts");
      void invalidate("connectors");
    } catch (e) {
      toast(e instanceof Error && e.message ? e.message : "Couldn't connect the Microsoft account. Try again.", { error: true });
    } finally {
      setConnecting(null);
    }
  };

  return (
    <SettingsPage
      title="Mail"
      testID="screen-connector-mail"
      error={imap.error}
      onRetry={() => void imap.refetch()}
      loading={imap.isPending && !imap.data}
      onRefresh={() => Promise.all([imap.refetch(), jmap.refetch(), connectors.refetch()])}
      right={<Button small kind="primary" icon="plus" label="Add" onPress={() => openSheet("add-mailbox", {})} testID="mail-add" />}
      fallback="Couldn't load the mailboxes."
    >
      <Section>
        {list.length ? (
          list.map((mailbox) => (
            <MailboxCard key={mailbox.key} mailbox={mailbox} onReconnect={microsoftConfigured ? () => void connectMicrosoft(mailbox.id) : undefined} reconnecting={connecting === mailbox.id} />
          ))
        ) : (
          <Empty testID="mail-empty">No mailboxes yet</Empty>
        )}
        <View style={{ flexDirection: "row", gap: space[2], flexWrap: "wrap" }}>
          <Button small kind="outline" icon="plus" label="Add mailbox" onPress={() => openSheet("add-mailbox", {})} testID="mail-add-mailbox" />
          {microsoftConfigured ? <Button small kind="outline" icon="mail" label="Connect Microsoft" busy={connecting === "new"} onPress={() => void connectMicrosoft()} testID="mail-connect-microsoft" /> : null}
        </View>
      </Section>
      {imapConnection ? <EnabledSwitch connectorId={imapConnection.id} name="IMAP mail" enabled={isEnabled(imapConnection)} /> : null}
    </SettingsPage>
  );
}

function MailboxCard({ mailbox, onReconnect, reconnecting }: { mailbox: Mailbox; onReconnect?: () => void; reconnecting: boolean }) {
  const st = useStyles();
  const isJmap = mailbox.kind === "jmap";
  const listKey = isJmap ? "jmap-accounts" : "email-accounts";
  const offerReconnect = mailbox.kind === "microsoft" && mailbox.needsReconnect && !!onReconnect;
  const status = mailboxStatus(mailbox);
  // A test the server could not pass is the test's answer, not a failed request: its own sentence is
  // shown under the row (an Error thrown from here would only reach useAction's fallback words), and
  // the list is read again, because the server keeps the result (last_tested_at, last_test_error) and
  // may have marked a reconnect.
  const [refused, setRefused] = useState<string | null>(null);
  const test = useAction(
    async () => {
      setRefused(null);
      if (isJmap) {
        const r = await settingsApi.testJmapAccount(mailbox.id);
        return { ok: r.status === "ok", count: r.mailbox_count ?? 0, message: r.message ?? "" };
      }
      const r = await settingsApi.testEmailAccount(mailbox.id);
      return { ok: r.status === "ok", count: r.folder_count ?? 0, message: r.message ?? "" };
    },
    {
      done: (r) => (r.ok ? `Working · ${r.count} ${r.count === 1 ? "folder" : "folders"}` : undefined),
      failed: "Couldn't test this mailbox. Try again.",
      refresh: [[listKey]],
      after: (r) => setRefused(r.ok ? null : r.message || "Couldn't sign in"),
    },
  );
  const testError = test.error ?? refused;
  const remove = useAction(() => (isJmap ? settingsApi.removeJmapAccount(mailbox.id) : settingsApi.removeEmailAccount(mailbox.id)), {
    done: `${mailbox.label} removed`,
    failed: "Couldn't remove this mailbox. Try again.",
    refresh: [[listKey], ["connectors"]],
  });
  const detail = [mailbox.address !== mailbox.label ? mailbox.address : null, mailbox.server].filter(Boolean).join(" · ");
  return (
    <Card testID={`mail-${mailbox.key}`}>
      <View style={st.head}>
        <Text variant="label" numberOfLines={1} style={st.title}>
          {mailbox.label}
        </Text>
        <Pill label={MAILBOX_KIND_LABEL[mailbox.kind]} testID={`mail-${mailbox.key}-kind`} />
      </View>
      {detail ? (
        <Text variant="caption" tone="muted" numberOfLines={1}>
          {detail}
        </Text>
      ) : null}
      {status && !testError ? (
        <Text variant="caption" tone={status.tone} numberOfLines={2} accessibilityRole={status.tone === "success" ? undefined : "alert"} testID={`mail-${mailbox.key}-status`}>
          {status.text}
        </Text>
      ) : null}
      {testError ? (
        <Text variant="caption" tone="danger" accessibilityRole="alert" testID={`mail-${mailbox.key}-test-error`}>
          {testError}
        </Text>
      ) : null}
      <CardActions>
        {offerReconnect ? (
          <Button small kind="primary" icon="refresh" label="Reconnect" busy={reconnecting} onPress={onReconnect} testID={`mail-${mailbox.key}-reconnect`} />
        ) : (
          <Button small kind="outline" icon="success" label="Test" busy={test.busy} onPress={() => void test.run()} testID={`mail-${mailbox.key}-test`} />
        )}
        <Button
          small
          kind="ghost"
          icon="delete"
          label="Remove"
          busy={remove.busy}
          onPress={() => openSheet("confirm", { title: `Remove ${mailbox.label}?`, body: "Nothing changes in your mailbox.", confirmLabel: "Remove", destructive: true, onConfirm: () => void remove.run(), testID: "mail-remove" })}
          testID={`mail-${mailbox.key}-remove`}
        />
      </CardActions>
    </Card>
  );
}

const useStyles = makeStyles(() => ({
  head: { flexDirection: "row", alignItems: "center", gap: space[2] },
  title: { flex: 1, minWidth: 0 },
}));
