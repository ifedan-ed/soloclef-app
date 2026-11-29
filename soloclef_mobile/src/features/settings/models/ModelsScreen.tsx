// More → Models (plan §2.9): the setup status, then the model of each of the
// account's jobs, as the website's Models page sets them: chat (also
// changeable from the chat), quick tasks, Studio outputs and vision. There
// is no image model: figures and infographics are drawn by the server's own
// code as SVG, not by a model. GET /model-roles still answers `image` for the
// builds installed before that; this screen neither shows, reads nor sends it.
// Each is one menu of the model proxy's names and the models of
// the account's own connections; "Server default" (or "Same as chat model")
// is the choice of none. A model withdrawn from the proxy is shown as gone,
// with a sentence, never silently replaced (internal/chat/models.go). Each
// change saves at once; a refused one shows the server's reason.
// Connecting providers is an administrator's job (More → Admin).
import type { UseQueryResult } from "@tanstack/react-query";

import { Notice } from "../../../ui/Notice";
import { Section } from "../../../ui/Section";
import { Select } from "../../../ui/Select";
import { Text } from "../../../ui/Text";
import { settingsApi, type ModelChoice } from "../api";
import { useChatModel, useModelRoles, useQuickModel, useSetupStatus, useStudioModel } from "../queries";
import { useAction } from "../useAction";
import { SettingsPage } from "../SettingsPage";
import { choiceOptions, choiceToSend, choiceValue, unavailableSentence } from "./modelChoice";

/** One job's picker, with what stops it working (a withdrawn model) under it. */
function ChoicePicker({ label, hint, choice, source, onChoose, busy, testID }: {
  label: string;
  hint: string;
  choice: ModelChoice | undefined;
  source?: "server" | "chat";
  onChoose: (model: string | null) => void;
  busy: boolean;
  testID: string;
}) {
  if (!choice) {
    return (
      <Text variant="small" tone="muted" testID={`${testID}-loading`}>
        {label}: loading…
      </Text>
    );
  }
  const warning = unavailableSentence(choice);
  return (
    <>
      <Select label={label} hint={hint} options={choiceOptions(choice, source)} value={choiceValue(choice)} onChange={(v) => onChoose(choiceToSend(v))} disabled={busy} testID={testID} />
      {warning ? (
        <Notice kind="warning" testID={`${testID}-unavailable`}>
          {warning}
        </Notice>
      ) : null}
    </>
  );
}

export function ModelsScreen() {
  const setup = useSetupStatus();
  const chat = useChatModel();
  const quick = useQuickModel();
  const studio = useStudioModel();
  const roles = useModelRoles();

  const setChat = useAction((model: string | null) => settingsApi.setChatModel(model), { failed: "Couldn't change the chat model", refresh: [["chat-model"], ["llm-setup"]] });
  const setQuick = useAction((model: string | null) => settingsApi.setQuickModel(model), { failed: "Couldn't change the quick tasks model", refresh: [["quick-model"]] });
  const setStudio = useAction((model: string | null) => settingsApi.setStudioModel(model), { failed: "Couldn't change the Studio outputs model", refresh: [["studio-model"]] });
  const setVision = useAction((model: string | null) => settingsApi.setModelRoles({ vision: model }), { failed: "Couldn't change the vision model", refresh: [["model-roles"]] });

  const reads: UseQueryResult<unknown>[] = [chat, quick, studio, roles];
  const error = chat.error ?? roles.error;
  const loading = chat.isPending && !chat.data;
  return (
    <SettingsPage title="Models" testID="screen-settings-models" error={error} onRetry={() => reads.forEach((r) => void r.refetch())} loading={loading} onRefresh={() => Promise.all(reads.map((r) => r.refetch()))} fallback="Couldn't load the models.">
      {setup.data?.status === "needs_setup" ? (
        <Notice kind="warning" title="No model is set up yet" testID="models-needs-setup">
          {setup.data.can_configure ? "An administrator connects providers on the website (Admin → Model connections); their models then show here." : "Ask an administrator to set up the models for this server."}
        </Notice>
      ) : null}
      <Section title="Model roles" intro="Pick which of the available models powers chat, quick tasks, Studio and vision.">
        <ChoicePicker label="Chat model" hint="Primary model for chat responses and agent tasks. You can also change it from the chat." choice={chat.data} onChoose={(m) => void setChat.run(m)} busy={setChat.busy} testID="models-chat" />
        <ChoicePicker
          label="Quick tasks model"
          hint="Runs small helper calls: Studio suggestions, follow-up questions, source guides and chat titles. A fast model keeps them instant; chat and Studio generation keep their own models."
          choice={quick.data}
          source="chat"
          onChoose={(m) => void setQuick.run(m)}
          busy={setQuick.busy}
          testID="models-quick"
        />
        <ChoicePicker
          label="Studio outputs model"
          hint="Writes every Studio output: video and audio scripts, reports, slides, mind maps, flashcards, quizzes, infographics and data tables. Chat and quick tasks keep their own models."
          choice={studio.data}
          source="chat"
          onChoose={(m) => void setStudio.run(m)}
          busy={setStudio.busy}
          testID="models-studio"
        />
      </Section>
      <Section title="Vision">
        <ChoicePicker label="Vision model" hint="Used to understand images in uploads and documents." choice={roles.data?.vision} onChoose={(m) => void setVision.run(m)} busy={setVision.busy} testID="models-vision" />
      </Section>
    </SettingsPage>
  );
}
