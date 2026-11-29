// The prompt sheets: New or Edit (one form), and a prompt's actions, with
// Delete confirmed on a page of the actions sheet (never a second sheet).
// A prompt is the person's own: there is nobody to share it with.
import { useState } from "react";
import { ScrollView, View } from "react-native";

import { errorMessage } from "../../lib/api/errors";
import { Button } from "../../ui/Button";
import { Field } from "../../ui/Field";
import { ListRow } from "../../ui/ListRow";
import { Segmented } from "../../ui/Segmented";
import type { SheetContentProps } from "../../ui/sheets/SheetHost";
import { SheetHeader } from "../../ui/sheets/Sheet";
import { useSheetPages } from "../../ui/sheets/SheetPages";
import { Text } from "../../ui/Text";
import { useToast } from "../../ui/Toast";
import { makeStyles } from "../../ui/theme/ThemeProvider";
import { space } from "../../ui/theme/tokens";
import { openSheet } from "../sheets/catalog";
import { useMe } from "../settings/account";
import { EMPTY_PROMPT, PROMPT_MODES, PROMPT_NAME_MAX, promptBody, promptProblem, SELECTION_TOKEN, type PromptForm, type PromptMode } from "./promptForm";
import { usePromptMutations, type Prompt } from "./promptQueries";

export function PromptFormSheet({ props, close }: SheetContentProps<{ prompt?: Prompt }>) {
  const st = useStyles();
  const toast = useToast();
  const me = useMe();
  const { create, update } = usePromptMutations(me.data?.id);
  const editing = props.prompt;
  const [form, setForm] = useState<PromptForm>(
    editing ? { name: editing.name, prompt: editing.prompt, mode: (editing.mode as PromptMode) ?? "transform" } : EMPTY_PROMPT,
  );
  const problem = promptProblem(form);
  const busy = create.isPending || update.isPending;
  const set = <K extends keyof PromptForm>(key: K, value: PromptForm[K]) => setForm((f) => ({ ...f, [key]: value }));

  const save = async () => {
    if (problem) {
      toast(problem, { error: true });
      return;
    }
    try {
      if (editing) await update.mutateAsync({ id: editing.id, ...promptBody(form) });
      else await create.mutateAsync(promptBody(form));
    } catch (e) {
      toast(errorMessage(e, "Couldn't save the prompt. Try again."), { error: true });
      return;
    }
    close(() => toast(editing ? "Prompt updated" : "Prompt created"));
  };

  return (
    <View>
      <SheetHeader title={editing ? "Edit prompt" : "New prompt"} onClose={() => close()} testID="prompt-form" />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={st.body}>
        <Field label="Name" value={form.name} onChangeText={(v) => set("name", v)} maxLength={PROMPT_NAME_MAX} placeholder="e.g. Fix grammar" autoCapitalize="sentences" testID="prompt-name" />
        <Field
          label="Prompt template"
          value={form.prompt}
          onChangeText={(v) => set("prompt", v)}
          multiline
          maxLines={8}
          placeholder={`e.g. Fix the grammar in the following text:\n\n${SELECTION_TOKEN}`}
          hint={`Use ${SELECTION_TOKEN} to insert the input text. If omitted, the text is appended automatically.`}
          testID="prompt-template"
        />
        <Text variant="label">Mode</Text>
        <Segmented<PromptMode>
          value={form.mode}
          onChange={(mode) => set("mode", mode)}
          label="Mode"
          testID="prompt-mode"
          options={PROMPT_MODES.map((m) => ({ value: m.value, label: m.label, testID: `prompt-mode-${m.value}` }))}
        />
        <Text variant="caption" tone="muted">
          {PROMPT_MODES.find((m) => m.value === form.mode)?.detail}
        </Text>
        <Button label={editing ? "Update" : "Create"} busy={busy} disabled={!!problem} onPress={() => void save()} testID="prompt-save" />
        <Button label="Cancel" kind="ghost" disabled={busy} onPress={() => close()} testID="prompt-cancel" />
      </ScrollView>
    </View>
  );
}

export function PromptActionsSheet({ props, close }: SheetContentProps<{ prompt: Prompt }>) {
  const st = useStyles();
  const toast = useToast();
  const me = useMe();
  const { remove } = usePromptMutations(me.data?.id);
  const pages = useSheetPages<"menu" | "delete">("menu");
  const { prompt } = props;

  const erase = async () => {
    try {
      await remove.mutateAsync(prompt.id);
    } catch (e) {
      toast(errorMessage(e, "Couldn't delete the prompt. Try again."), { error: true });
      return;
    }
    close(() => toast("Prompt deleted"));
  };

  if (pages.page === "delete") {
    return (
      <View>
        <SheetHeader title="Delete prompt" onBack={pages.back} onClose={() => close()} testID="prompt-delete" />
        <View style={st.body}>
          <Text>
            This cannot be undone. <Text variant="label">{prompt.name}</Text> will be permanently removed.
          </Text>
          <Button label="Delete prompt" kind="destructive" feelAs="delete" busy={remove.isPending} onPress={() => void erase()} testID="prompt-delete-confirm" />
          <Button label="Cancel" kind="ghost" onPress={pages.back} testID="prompt-delete-cancel" />
        </View>
      </View>
    );
  }
  return (
    <View>
      <SheetHeader title={prompt.name} onClose={() => close()} testID="prompt-actions" />
      <View style={st.list}>
        <ListRow icon="edit" label="Edit" chevron={false} onPress={() => close(() => openSheet("prompt-form", { prompt }))} testID="prompt-action-edit" />
        <ListRow icon="delete" label="Delete" danger chevron={false} onPress={() => pages.push("delete")} testID="prompt-action-delete" />
      </View>
    </View>
  );
}

const useStyles = makeStyles(() => ({
  body: { padding: space[4], gap: space[3] },
  list: { paddingVertical: space[2] },
}));
