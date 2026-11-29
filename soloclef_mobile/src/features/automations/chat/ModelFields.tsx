// The automation's model picker (the web's automation-model-fields.tsx), for
// the builder's Models step and a chat draft's card (DraftForm): "Your chat
// model" (none of its own: each run uses the account's chat model as it is
// then), or one model from the account's chat-model menu. A chosen model the menu no longer lists stays shown, with
// the sentence the server would refuse it with; with the account's model,
// the server's model-eligibility check says when that model can't run one.
import { View } from "react-native";

import { Notice } from "../../../ui/Notice";
import { Loading } from "../../../ui/Problem";
import { Select } from "../../../ui/Select";
import { makeStyles } from "../../../ui/theme/ThemeProvider";
import { space } from "../../../ui/theme/tokens";
import type { ModelChoice } from "../../settings/api";
import type { BuilderModels } from "../lib/builderSchema";
import { ACCOUNT_MODEL, automationModelOptions, withdrawnSentence } from "../lib/automationModel";
import { useModelEligibility } from "../queries";

export function ModelFields({ chatModel, loading, value, error, onChange, testID = "models" }: {
  /** The account's chat-model menu (useChatModel). */
  chatModel: ModelChoice | undefined;
  loading: boolean;
  value: BuilderModels;
  error?: string;
  onChange: (next: BuilderModels) => void;
  testID?: string;
}) {
  const st = useStyles();
  const eligibility = useModelEligibility(value.chat === null);
  if (loading && !chatModel) return <Loading on testID={`${testID}-loading`} />;
  const withdrawn = withdrawnSentence(chatModel, value.chat);
  const refused = value.chat === null && eligibility.data && !eligibility.data.allowed ? eligibility.data.violations.map((v) => v.reason).join(" ") || "Your chat model can't run an automation now." : null;
  return (
    <View style={st.wrap}>
      <Select
        label="Model"
        hint={error ?? "Runs the agent's tasks. With your chat model, a change of it in More → Models reaches this automation too."}
        options={automationModelOptions(chatModel, value.chat)}
        value={value.chat ?? ACCOUNT_MODEL}
        onChange={(v) => onChange({ chat: v === ACCOUNT_MODEL ? null : v })}
        testID={`${testID}-chat`}
      />
      {withdrawn ? (
        <Notice kind="warning" testID={`${testID}-withdrawn`}>
          {withdrawn}
        </Notice>
      ) : null}
      {refused ? (
        <Notice kind="warning" testID={`${testID}-not-eligible`}>
          {refused}
        </Notice>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles(() => ({
  wrap: { gap: space[3] },
}));
