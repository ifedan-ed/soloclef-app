// draft_email's card in an answer: the draft the server stores, on the same
// card the Drafts waiting screen uses (features/mailDrafts/MailDraftCard),
// with Send and Discard. The tool asks for no approval: this card is the
// question, and the only place the message can be sent from (the web's
// MailDraftToolUI). The call's result names the draft and nothing else
// (lib/chat/mailDraftCard.ts), so what is shown is always the stored draft.
import { useQueryClient } from "@tanstack/react-query";

import { accountKey } from "../../../lib/api/queryKeys";
import { MailDraftCard } from "../../mailDrafts/MailDraftCard";
import { useAccountScope } from "../../settings/account";

export function MailDraftToolCard({ draftId }: { draftId: string }) {
  const client = useQueryClient();
  const { accountId } = useAccountScope();
  // Sent or discarded here, the draft is off the Drafts waiting list too: the
  // list is read again next time it shows rather than offering a draft gone.
  const settled = () => {
    if (accountId) void client.invalidateQueries({ queryKey: accountKey(accountId, "mail-drafts") });
  };
  return <MailDraftCard key={draftId} draftId={draftId} onSettled={settled} testID="tool-mail-draft" />;
}
