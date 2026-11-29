// More → Public links (plan §2.8): every Studio output this account has
// shared, newest first (the server's order). Chats and notebooks cannot be
// shared, so an output link is the only kind there is.
// Copy, Share, Open (in the browser) and Revoke (confirmed on a sheet).
// Every link is the account's own, so every one may be revoked here.
import * as WebBrowser from "expo-web-browser";
import { View } from "react-native";

import { shortDate } from "../../../lib/format/dates";
import { serverUrl } from "../../../lib/api/server";
import { copyText, shareLink } from "../../../lib/share/share";
import { Button } from "../../../ui/Button";
import { Card, CardActions } from "../../../ui/Card";
import { Icon } from "../../../ui/Icon";
import { Notice } from "../../../ui/Notice";
import { Pill } from "../../../ui/Pill";
import { Empty } from "../../../ui/Problem";
import { sheets } from "../../../ui/sheets/sheetQueue";
import { Text } from "../../../ui/Text";
import { useToast } from "../../../ui/Toast";
import { makeStyles, useTheme } from "../../../ui/theme/ThemeProvider";
import { space } from "../../../ui/theme/tokens";
import { openSheet } from "../../sheets/catalog";
import { settingsApi, type Snapshot } from "../api";
import { usePublicLinks } from "../queries";
import { publicLinkUrl } from "../rules";
import { useAction } from "../useAction";
import { SettingsPage } from "../SettingsPage";

type Row = { key: string; title: string; url: string; createdAt: string; expiresAt: string | null; expired: boolean; revoke: () => Promise<unknown> };

export function PublicLinksScreen() {
  const links = usePublicLinks();
  const rows: Row[] = (links.data ?? []).map(
    (snapshot: Snapshot): Row => ({
      key: `snapshot-${snapshot.id}`,
      // The server lists an output link under the output's title.
      title: snapshot.thread_title,
      url: publicLinkUrl(serverUrl(), snapshot.share_token),
      createdAt: snapshot.created_at,
      expiresAt: snapshot.expires_at ?? null,
      expired: !!snapshot.is_expired,
      revoke: () => settingsApi.revokeSnapshot(snapshot.id),
    }),
  );
  return (
    <SettingsPage
      title="Public links"
      testID="screen-settings-public-links"
      error={links.error}
      onRetry={() => void links.refetch()}
      loading={links.isPending && !links.data}
      onRefresh={() => links.refetch()}
      fallback="Couldn't load the public links. Please try again later."
    >
      <Notice kind="info">A public link is a read-only copy of one Studio output that anyone with the address can open. It expires. Revoke one here to turn it off at once.</Notice>
      {rows.length ? (
        rows.map((row) => <LinkCard key={row.key} row={row} />)
      ) : links.data ? (
        <Empty testID="public-links-empty">{"No public links. Share a finished Studio output from its viewer."}</Empty>
      ) : null}
    </SettingsPage>
  );
}

function LinkCard({ row }: { row: Row }) {
  const st = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const revoke = useAction(row.revoke, { done: "Link revoked", failed: "Couldn't revoke the link. Please try again.", refresh: [["snapshots"]] });
  const when = `Created ${shortDate(row.createdAt)} · ${row.expiresAt ? (row.expired ? `Expired ${shortDate(row.expiresAt)}` : `Expires ${shortDate(row.expiresAt)}`) : "Never expires"}`;
  return (
    <Card testID={row.key}>
      <View style={st.head}>
        <Icon name="document" size={16} color={colors.mutedFg} />
        <Text variant="label" numberOfLines={1} style={st.grow}>
          {row.title}
        </Text>
        {row.expired ? <Pill label="Expired" tone="danger" /> : null}
      </View>
      <Text variant="caption" tone="muted">
        {when}
      </Text>
      <CardActions>
        <Button small kind="outline" icon="copy" label="Copy link" disabled={row.expired} onPress={() => void copyText(row.url).then((ok) => toast(ok ? "Copied" : "Couldn't copy the link. Select it and copy it yourself.", { error: !ok }))} testID={`${row.key}-copy`} />
        {!row.expired ? <Button small kind="outline" icon="share" label="Share" onPress={() => void shareLink(row.url, row.title).then((r) => r === "copied" && toast("Copied"))} testID={`${row.key}-share`} /> : null}
        {!row.expired ? <Button small kind="ghost" icon="open" label="Open" onPress={() => sheets.whenClear(() => void WebBrowser.openBrowserAsync(row.url).catch(() => {}))} testID={`${row.key}-open`} /> : null}
        <Button
          small
          kind="ghost"
          icon="delete"
          label="Revoke"
          busy={revoke.busy}
          onPress={() => openSheet("confirm", { title: "Revoke this public link?", body: `“${row.title}” will stop opening for everyone who has the link. This can't be undone; you can share it again to make a new link.`, confirmLabel: "Revoke", destructive: true, onConfirm: () => void revoke.run(), testID: "public-link-revoke" })}
          testID={`${row.key}-revoke`}
        />
      </CardActions>
    </Card>
  );
}

const useStyles = makeStyles(() => ({
  head: { flexDirection: "row", alignItems: "center", gap: space[2] },
  grow: { flex: 1, minWidth: 0 },
}));
