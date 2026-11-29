// An output's … menu (plan §2.5), the web's row menu as a sheet: Open (or
// Play), Try again for a failed one, Rename and Delete (each confirmed on a
// page of this sheet, never in a system alert), Share publicly, Keep offline
// or Remove from this phone, and "Made with <model>" at the foot, as the
// web's row menu ends (and the output's page, OutputScreen.tsx; left out
// 2026-10-10, back 2026-10-11: the owner's call).
import { useState } from "react";
import { ScrollView, TextInput, View } from "react-native";

import { filesAvailable } from "../../lib/files/fs";
import { removeKept, useIsKept } from "../../lib/files/kept";
import { isStudioKind, OUTPUT_TITLE_MAX_CHARS } from "../../lib/studio/catalog";
import { WORDS } from "../../lib/studio/labels";
import { retryRequest } from "../../lib/studio/request";
import { Button } from "../../ui/Button";
import { ListRow } from "../../ui/ListRow";
import type { SheetContentProps } from "../../ui/sheets/SheetHost";
import { SheetHeader } from "../../ui/sheets/Sheet";
import { useSheetPages } from "../../ui/sheets/SheetPages";
import { Text } from "../../ui/Text";
import { makeStyles, useTheme } from "../../ui/theme/ThemeProvider";
import { MAX_FONT_SCALE, radius, space, type } from "../../ui/theme/tokens";
import { useToast } from "../../ui/Toast";
import { openSheet } from "../sheets/catalog";
import { useStudioMutations, useStudioOutput, useStudioScope } from "./queries";
import { openOutput } from "./StudioPane";

type Page = "menu" | "rename" | "delete";

export function OutputMenuSheet({ props, close }: SheetContentProps<{ notebookId: number; outputId: number; keep?: () => void }>) {
  const { notebookId, outputId } = props;
  const st = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const pages = useSheetPages<Page>("menu");
  const { scope } = useStudioScope(notebookId);
  const { output } = useStudioOutput(notebookId, outputId);
  const mutations = useStudioMutations(scope);
  const kept = useIsKept(output?.artifact_id);
  const [draft, setDraft] = useState(output?.title ?? "");
  const [busy, setBusy] = useState(false);

  if (!output) {
    return (
      <View>
        <SheetHeader title="Output" onClose={() => close()} testID="output-menu" />
        <Text tone="muted" style={st.note}>
          {WORDS.loading}
        </Text>
      </View>
    );
  }
  const ready = output.status === "ready";
  const failed = output.status === "failed" || output.status === "cancelled";
  const madeWith = output.generated_by?.model ? (output.generated_by.fallback ? WORDS.made_with_fallback(String(output.generated_by.model)) : WORDS.made_with(String(output.generated_by.model))) : null;

  if (pages.page === "rename") {
    const save = async () => {
      const title = draft.trim();
      if (!title) return;
      setBusy(true);
      try {
        await mutations.rename.mutateAsync({ outputId, title });
        close();
      } catch (e) {
        toast(e instanceof Error && e.message ? e.message : "Couldn't rename it.", { error: true });
        setBusy(false);
      }
    };
    return (
      <View>
        <SheetHeader title={WORDS.rename} onBack={pages.back} onClose={() => close()} testID="output-menu-rename" />
        <View style={st.body}>
          <TextInput testID="output-rename-input" accessibilityLabel={WORDS.rename} value={draft} onChangeText={setDraft} maxLength={OUTPUT_TITLE_MAX_CHARS} autoFocus style={[st.input, { color: colors.fg, borderColor: colors.input }]} maxFontSizeMultiplier={MAX_FONT_SCALE} returnKeyType="done" onSubmitEditing={() => void save()} />
          <View style={st.actions}>
            <Button kind="ghost" label="Cancel" onPress={pages.back} testID="output-rename-cancel" style={{ flex: 1 }} />
            <Button label="Save" onPress={() => void save()} busy={busy} disabled={busy || !draft.trim()} testID="output-rename-save" style={{ flex: 1 }} />
          </View>
        </View>
      </View>
    );
  }

  if (pages.page === "delete") {
    const remove = async () => {
      setBusy(true);
      try {
        await mutations.remove.mutateAsync(outputId);
        if (output.artifact_id && kept) await removeKept(output.artifact_id).catch(() => {});
        close();
      } catch (e) {
        toast(e instanceof Error && e.message ? e.message : "Couldn't delete it.", { error: true });
        setBusy(false);
      }
    };
    return (
      <View>
        <SheetHeader title={WORDS.delete} onBack={pages.back} onClose={() => close()} testID="output-menu-delete" />
        <View style={st.body}>
          <Text accessibilityLiveRegion="polite">{WORDS.delete_output_confirm(output.title)}</Text>
          <View style={st.actions}>
            <Button kind="ghost" label="Cancel" onPress={pages.back} testID="output-delete-cancel" style={{ flex: 1 }} />
            <Button kind="destructive" feelAs="delete" label={WORDS.delete} onPress={() => void remove()} busy={busy} disabled={busy} testID="output-delete-confirm" style={{ flex: 1 }} />
          </View>
        </View>
      </View>
    );
  }

  const retry = async () => {
    if (!isStudioKind(output.kind)) return;
    try {
      await mutations.generate.mutateAsync(retryRequest({ kind: output.kind, title: output.title, options: output.options as Record<string, unknown> }));
      close(() => toast(WORDS.generation_started));
    } catch (e) {
      toast(e instanceof Error && e.message ? e.message : WORDS.generate_failed, { error: true });
    }
  };

  return (
    <View>
      <SheetHeader title={output.title} onClose={() => close()} testID="output-menu" />
      <ScrollView>
        {ready ? <ListRow icon={output.kind === "audio" || output.kind === "video" ? "play" : "openOutside"} label={output.kind === "audio" || output.kind === "video" ? WORDS.play : WORDS.open} chevron={false} onPress={() => close(() => openOutput(notebookId, outputId))} testID="output-menu-open" /> : null}
        {failed ? <ListRow icon="retry" label={WORDS.try_again} chevron={false} onPress={() => void retry()} testID="output-menu-retry" /> : null}
        {ready ? <ListRow icon="globe" label={WORDS.share_output} chevron={false} onPress={() => close(() => openSheet("share-output", { notebookId, outputId }))} testID="output-menu-share" /> : null}
        {ready && output.artifact_id && filesAvailable() ? (
          kept ? (
            <ListRow icon="kept" label="Remove from this phone" detail="Kept offline" chevron={false} onPress={() => void removeKept(output.artifact_id!).then(() => close(() => toast("Removed from this phone.")))} testID="output-menu-unkeep" />
          ) : (
            <ListRow icon="keep" label="Keep offline" detail="Its files stay on this phone" chevron={false} onPress={() => close(() => props.keep?.() ?? openOutput(notebookId, outputId))} testID="output-menu-keep" />
          )
        ) : null}
        <ListRow
          icon="pencil"
          label={WORDS.rename}
          onPress={() => {
            setDraft(output.title);
            pages.push("rename");
          }}
          testID="output-menu-rename"
        />
        <ListRow icon="delete" label={WORDS.delete} danger onPress={() => pages.push("delete")} testID="output-menu-delete" />
        {madeWith ? (
          <Text variant="caption" tone="muted" style={st.note} testID="output-menu-made-with">
            {madeWith}
          </Text>
        ) : null}
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles(() => ({
  body: { padding: space[4], gap: space[3] },
  note: { paddingHorizontal: space[4], paddingVertical: space[3] },
  input: { ...type.body, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space[3], paddingVertical: space[2], minHeight: 48 },
  actions: { flexDirection: "row", gap: space[2] },
}));
