// Drafts waiting (/mail/drafts): every email the assistant drafted that
// still waits for its owner, each on the draft card, sent or discarded
// here. The web's /dashboard/mail/drafts. A waiting draft's push opens it
// (soloclef_notify sends the path), and so does its Inbox row (the row's
// link is the web page, which features/inbox/targets.ts maps to this one).
//
// It is the one place a draft made by an automation can be sent from: the
// run's own conversation is deleted when the run ends, card and all.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { View } from "react-native";

import { dateTime } from "../../lib/format/dates";
import { accountKey } from "../../lib/api/queryKeys";
import { Empty } from "../../ui/Problem";
import { Text } from "../../ui/Text";
import { useToast } from "../../ui/Toast";
import { makeStyles } from "../../ui/theme/ThemeProvider";
import { space } from "../../ui/theme/tokens";
import { useAccountScope } from "../settings/account";
import { SettingsPage } from "../settings/SettingsPage";
import { MailDraftCard } from "./MailDraftCard";
import { mailDraftsApi, type WaitingDraft, type WaitingDrafts } from "./mailDraftsApi";
import type { SettledOutcome } from "./useMailDraft";

export function MailDraftsScreen() {
  const st = useStyles();
  const toast = useToast();
  const client = useQueryClient();
  const { accountId } = useAccountScope();
  const key = accountKey(accountId ?? "-", "mail-drafts");
  const list = useQuery({
    queryKey: key,
    queryFn: mailDraftsApi.waiting,
    enabled: !!accountId,
    // A draft can be sent from the web too; a kept list could offer one
    // already gone. The list names subjects, so it is never saved on the phone.
    staleTime: 0,
    meta: { noPersist: true },
  });
  const drafts = list.data?.drafts ?? [];

  // Taken off at once, not refetched: the person just watched it go, and a
  // refetch would redraw every other card, each asking for a new go-ahead.
  const settled = (draftId: string, outcome: SettledOutcome) => {
    toast(outcome === "sent" ? "Email sent" : "Draft discarded");
    const next = client.setQueryData<WaitingDrafts>(key, (current) => (current ? { ...current, drafts: current.drafts.filter((d) => d.id !== draftId) } : current));
    if (next && next.more && next.drafts.length === 0) void client.invalidateQueries({ queryKey: key });
  };

  return (
    <SettingsPage
      title="Drafts waiting"
      subtitle="Nothing is sent until you press Send."
      testID="screen-mail-drafts"
      error={list.error}
      onRetry={() => void list.refetch()}
      loading={list.isPending && !list.data}
      onRefresh={() => list.refetch()}
      fallback="Couldn't load your drafts."
    >
      {list.data && drafts.length === 0 ? (
        <Empty icon="mail" title="No drafts waiting" testID="mail-drafts-empty">
          When the assistant drafts an email for you, in a chat or an automation, it waits here until you send or discard it.
        </Empty>
      ) : (
        drafts.map((draft) => <WaitingItem key={draft.id} draft={draft} onSettled={(outcome) => settled(draft.id, outcome)} />)
      )}
      {list.data?.more && drafts.length > 0 ? (
        <Text variant="caption" tone="muted" style={st.center}>
          More drafts are waiting than are shown. Send or discard these to see the rest.
        </Text>
      ) : null}
    </SettingsPage>
  );
}

/** One draft: where and when it was made, then its card. */
function WaitingItem({ draft, onSettled }: { draft: WaitingDraft; onSettled: (outcome: SettledOutcome) => void }) {
  const st = useStyles();
  const parts = [`From ${draft.account_label || "your mailbox"}`, `Drafted ${dateTime(draft.created_at)}`];
  if (draft.status !== "sending") parts.push(`Can be sent until ${dateTime(draft.expires_at)}`);
  return (
    <View style={st.item} testID={`mail-drafts-item-${draft.id}`}>
      <Text variant="caption" tone="muted">
        {parts.join(" · ")}
      </Text>
      <MailDraftCard draftId={draft.id} onSettled={onSettled} testID={`mail-draft-${draft.id}`} />
    </View>
  );
}

const useStyles = makeStyles(() => ({
  item: { gap: space[2] },
  center: { textAlign: "center" },
}));
