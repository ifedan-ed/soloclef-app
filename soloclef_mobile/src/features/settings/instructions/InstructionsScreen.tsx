// More → System instructions (plan §2.9): the account's standing
// instructions to every chat, up to 4000 characters, with the lint check at
// save time (the warnings never block the save) and Clear; and the citations
// switch. Both are the account's own settings (GET and PATCH
// /api/v1/users/me/settings), as the website's Instructions page has them.
// A notebook's own chat instructions win inside that notebook.
import { useState } from "react";
import { View } from "react-native";

import { Button } from "../../../ui/Button";
import { Field } from "../../../ui/Field";
import { Notice } from "../../../ui/Notice";
import { SwitchRow } from "../../../ui/SwitchRow";
import { Text } from "../../../ui/Text";
import { makeStyles } from "../../../ui/theme/ThemeProvider";
import { space } from "../../../ui/theme/tokens";
import { settingsApi, type AccountSettings, type LintWarning } from "../api";
import { useAccountSettings, useInvalidateSettings } from "../queries";
import { isOverLimit, lintMessage, MAX_INSTRUCTIONS_CHARS, savedInstructions } from "../rules";
import { useAction } from "../useAction";
import { PageFooter, SettingsPage } from "../SettingsPage";

export function InstructionsScreen() {
  const st = useStyles();
  const settings = useAccountSettings();
  const invalidate = useInvalidateSettings();
  const [text, setText] = useState("");
  const [warnings, setWarnings] = useState<LintWarning[]>([]);
  const [checking, setChecking] = useState(false);
  const saved = settings.data;
  // The text starts from what the server says, and starts again when it changes: set during the render.
  const [seeded, setSeeded] = useState<AccountSettings | undefined>(undefined);
  if (saved && saved !== seeded) {
    setSeeded(saved);
    setText(saved.chat_instructions || "");
  }
  const changed = !!saved && (saved.chat_instructions || "") !== text;
  const overLimit = isOverLimit(text);
  const count = savedInstructions(text).length;

  const save = useAction(
    async () => {
      const next = savedInstructions(text);
      let found: LintWarning[] = [];
      if (next) {
        setChecking(true);
        try {
          found = (await settingsApi.lintInstructions(next)).warnings;
        } catch {
          // The check is advisory; a failed check never stops the save.
        } finally {
          setChecking(false);
        }
      }
      setWarnings(found);
      await settingsApi.updateSettings({ chat_instructions: next });
      void invalidate("settings");
      return found.length;
    },
    { done: (n) => (n ? "System instructions saved, with warnings below" : "System instructions saved"), failed: "Failed to save system instructions" },
  );
  // The switch is its own write: it changes nothing typed in the box above.
  const citations = useAction((on: boolean) => settingsApi.updateSettings({ citations_enabled: on }), {
    done: (_r, on) => (on ? "Citations on" : "Citations off"),
    failed: "Could not change citations",
    refresh: [["settings"]],
  });

  return (
    <SettingsPage
      title="System instructions"
      testID="screen-settings-instructions"
      error={settings.error}
      onRetry={() => void settings.refetch()}
      loading={settings.isPending && !settings.data}
      keyboard
      fallback="Failed to load the instructions."
      footer={
        <PageFooter testID="instructions-footer">
          <Button label={checking ? "Checking…" : save.busy ? "Saving…" : "Save instructions"} busy={save.busy} disabled={!changed || overLimit} onPress={() => void save.run()} style={st.grow} testID="instructions-save" />
        </PageFooter>
      }
    >
      <Notice kind="info">
        Tone, audience, format and length: these shape every answer, in chat and in Studio. A notebook&apos;s own instructions win inside that notebook. Answers still come only from your sources, keep their citations and follow the safety rules; instructions that try to change those are ignored.
      </Notice>
      <Field
        label="Your instructions"
        value={text}
        onChangeText={setText}
        multiline
        mono
        placeholder="For example: be concise, use British English, give a worked example for each formula."
        error={overLimit ? `Keep instructions to ${MAX_INSTRUCTIONS_CHARS.toLocaleString()} characters or fewer.` : null}
        style={st.editor}
        testID="instructions-text"
      />
      <View style={st.row}>
        <Text variant="caption" tone={overLimit ? "danger" : "muted"} testID="instructions-count">
          {count.toLocaleString()} / {MAX_INSTRUCTIONS_CHARS.toLocaleString()} characters
        </Text>
        {text.length > 0 ? <Button small kind="ghost" label="Clear" onPress={() => setText("")} testID="instructions-clear" /> : null}
      </View>
      {warnings.length ? (
        <Notice kind="warning" title="Some instructions won't be followed" testID="instructions-warnings">
          <View style={st.warnings}>
            {warnings.map((w) => (
              <View key={w.code}>
                <Text variant="small" tone="warning">
                  {lintMessage(w.code)}
                </Text>
                {w.quote ? (
                  <Text variant="caption" tone="muted">
                    “{w.quote}”
                  </Text>
                ) : null}
              </View>
            ))}
          </View>
        </Notice>
      ) : null}
      {text.trim().length === 0 && !changed ? (
        <Notice kind="info" testID="instructions-none">
          No instructions yet: answers use the default style.
        </Notice>
      ) : null}
      {saved ? (
        <SwitchRow
          label="Citations"
          detail="Number each claim in an answer and link it to the passage it came from."
          value={saved.citations_enabled}
          disabled={citations.busy}
          onChange={(on) => void citations.run(on)}
          testID="instructions-citations"
        />
      ) : null}
    </SettingsPage>
  );
}

const useStyles = makeStyles(() => ({
  grow: { flex: 1 },
  editor: { minHeight: 200 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space[2] },
  warnings: { gap: space[2] },
}));
