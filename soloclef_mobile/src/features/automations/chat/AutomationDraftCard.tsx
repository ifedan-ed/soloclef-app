// The chat's card for an automation the `create_automation` tool drafted.
// The tool asks for no approval of its own: this card is the approval. Its
// output carries only the draft's id; the card reads the stored draft as its
// owner (useAutomationDraft) and is the only way it becomes an automation: a
// press on Create, with the person's edits, or Discard. The edits are kept on
// the draft as they are made (DraftForm), so the chat's change starts from them.
//
// States: loading; pending (the editable form, DraftForm, or a read-only
// summary for a draft the card cannot edit); created (with Open automation);
// discarded; superseded (the chat drafted it again); not found or not loaded.
import { router } from "expo-router";
import { ActivityIndicator, View } from "react-native";

import { known, plainWords } from "../../../lib/api/openEnum";
import { Button } from "../../../ui/Button";
import { Notice } from "../../../ui/Notice";
import { Text } from "../../../ui/Text";
import { useTheme } from "../../../ui/theme/ThemeProvider";
import { space } from "../../../ui/theme/tokens";
import { CardButtons, CardDivider, CardFrame, CardHead, CardSection } from "../../chat/tools/CardFrame";
import { draftFields } from "../lib/draftFields";
import type { AutomationCreateRequest } from "../schemas";
import { DraftActions } from "./DraftActions";
import { DRAFT_STATUS_WORDS, triggerSentence } from "./draftCardWords";
import type { AutomationDraftView } from "./draftsApi";
import { DraftForm } from "./DraftForm";
import { useAutomationDraft, type DraftBusy } from "./useAutomationDraft";

export function AutomationDraftCard({ draftId, testID = "automation-draft" }: { draftId: string; testID?: string }) {
  const { colors } = useTheme();
  const draft = useAutomationDraft(draftId);
  const { view, busy, problem } = draft;

  if (!view && draft.loading) {
    return (
      <CardFrame testID={`${testID}-loading`}>
        <CardHead icon="automations" title="Automation draft" subtitle="Loading the draft…" right={<ActivityIndicator size="small" color={colors.mutedFg} />} />
      </CardFrame>
    );
  }
  if (!view) {
    return (
      <CardFrame testID={`${testID}-unavailable`}>
        <CardHead
          icon="warning"
          title={draft.notFound ? "This draft no longer exists" : "Couldn't load the draft"}
          subtitle={draft.notFound ? "Ask in the chat for a new one." : "Check your connection and try again."}
        />
        {draft.notFound ? null : (
          <CardButtons>
            <Button small kind="outline" icon="retry" label="Try again" onPress={draft.reload} testID={`${testID}-retry`} />
          </CardButtons>
        )}
      </CardFrame>
    );
  }

  // The server's sentence for a refused press, on whatever the card shows now
  // (a 409 has read the draft again, so it may be settled by then).
  const refusal = problem ? (
    <Notice kind="error" testID={`${testID}-problem`}>
      {problem}
    </Notice>
  ) : null;

  if (view.status !== "pending") {
    // A settled status this build has no words for (the server added one): its name in plain words.
    const words = known(DRAFT_STATUS_WORDS, view.status) ?? { title: plainWords(view.status), subtitle: "" };
    // A created card shows what Create saved (edits included); the others the draft.
    const shown = view.status === "created" ? view.automation : view.request;
    const when = shown?.triggers[0] ? triggerSentence(shown.triggers[0] as AutomationCreateRequest["triggers"][number], view.folders) : null;
    return (
      <CardFrame testID={`${testID}-${view.status}`}>
        <CardHead icon={view.status === "created" ? "succeeded" : "automations"} title={words.title} subtitle={shown?.name ?? "The automation was deleted since."} testID={`${testID}-head`} />
        <CardDivider />
        <CardSection>
          {when ? (
            <Text variant="small" testID={`${testID}-when`}>
              {when}
            </Text>
          ) : null}
          <Text variant="small" tone="muted">
            {words.subtitle}
          </Text>
          {refusal}
        </CardSection>
        {view.status === "created" && view.automation_id !== null && view.automation ? (
          <CardButtons>
            <Button
              small
              icon="open"
              label="Open automation"
              onPress={() => router.push({ pathname: "/automation/[id]", params: { id: String(view.automation_id) } })}
              testID={`${testID}-open`}
            />
          </CardButtons>
        ) : null}
      </CardFrame>
    );
  }

  const fields = draftFields(view.request);
  return (
    <CardFrame testID={testID}>
      <CardHead icon="automations" title="Create automation" subtitle="Check the draft, change what you need, then create it. Or ask in the chat for changes." testID={`${testID}-head`} />
      <CardDivider />
      <CardSection>
        {refusal}
        {fields ? (
          // Keyed by the draft, and by the times it moved on under the card: a
          // different draft in the same row, or one the chat or another device
          // changed meanwhile, starts from its own fields.
          <DraftForm
            key={`${view.id}:${draft.generation}`}
            request={view.request}
            version={view.version}
            initial={fields}
            folders={view.folders}
            busy={busy}
            keepState={draft.keepState}
            onCreate={(request) => void draft.create(request)}
            onDiscard={() => void draft.discard()}
            onKeep={draft.keep}
            testID={testID}
          />
        ) : (
          <ReadOnlyDraft view={view} busy={busy} onCreate={(request) => void draft.create(request)} onDiscard={() => void draft.discard()} testID={testID} />
        )}
      </CardSection>
    </CardFrame>
  );
}

/**
 * A draft with more in it than the card's fields stand for (several steps or
 * triggers, a condition, a hand-written filter): shown as it is, created as
 * it is, and changed by asking in the chat, never by guessing which field
 * means what.
 */
function ReadOnlyDraft({ view, busy, onCreate, onDiscard, testID }: { view: AutomationDraftView; busy: DraftBusy; onCreate: (request: AutomationCreateRequest) => void; onDiscard: () => void; testID: string }) {
  const { request } = view;
  return (
    <View style={{ gap: space[3] }} testID={`${testID}-readonly`}>
      <View style={{ gap: 2 }}>
        <Text variant="label">{request.name}</Text>
        {request.description ? (
          <Text variant="small" tone="muted">
            {request.description}
          </Text>
        ) : null}
      </View>
      {request.triggers.length ? (
        request.triggers.map((trigger, i) => (
          <Text key={i} variant="small" testID={`${testID}-trigger-${i}`}>
            {triggerSentence(trigger, view.folders)}
          </Text>
        ))
      ) : (
        <Text variant="small" tone="muted">
          No schedule: it runs only when started by hand.
        </Text>
      )}
      <Text variant="caption" tone="muted">
        This draft has more in it than the card can change. To change it, ask in the chat.
      </Text>
      <DraftActions busy={busy} blocked={null} onCreate={() => onCreate(request)} onDiscard={onDiscard} testID={testID} />
    </View>
  );
}
