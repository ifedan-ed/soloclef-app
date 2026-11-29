// A card's menu on the Notebooks home (plan §2.1; the web's notebook-card
// menu): Rename, Pin to featured or Remove from featured, Copy notebook,
// and Delete: every notebook is the account's own. Rename and the delete confirm are
// pages of this sheet; a choice runs once the sheet has gone.
import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState } from "react";
import { ScrollView, View } from "react-native";

import { calls } from "../../../lib/api/instance";
import { errorMessage } from "../../../lib/api/errors";
import { accountKey } from "../../../lib/api/queryKeys";
import { Button } from "../../../ui/Button";
import { ListRow } from "../../../ui/ListRow";
import type { SheetContentProps } from "../../../ui/sheets/SheetHost";
import { SheetHeader } from "../../../ui/sheets/Sheet";
import { useSheetPages } from "../../../ui/sheets/SheetPages";
import { Text } from "../../../ui/Text";
import { TextField } from "../../../ui/TextField";
import { useToast } from "../../../ui/Toast";
import { makeStyles } from "../../../ui/theme/ThemeProvider";
import { space } from "../../../ui/theme/tokens";
import { useAccountScope } from "../../settings/account";
import { TITLE_MAX_CHARS, useNotebookActions } from "../notebookActions";

type Page = "menu" | "rename" | "delete";

export function NotebookCardMenuSheet({ props, close }: SheetContentProps<{ notebookId: number }>) {
  const st = useStyles();
  const toast = useToast();
  const pages = useSheetPages<Page>("menu");
  const { accountId } = useAccountScope();
  const actions = useNotebookActions(accountId);
  const list = useQuery({
    queryKey: accountKey(accountId ?? "-", "notebooks"),
    queryFn: calls.notebooks,
    enabled: !!accountId,
  });
  const notebook = list.data?.find((n) => n.id === props.notebookId);
  const title = notebook?.title || "Untitled notebook";
  const [draft, setDraft] = useState(title);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  if (!notebook || !actions) {
    return (
      <View style={st.sheet}>
        <SheetHeader title="Notebook" onClose={() => close()} testID="card-menu" />
        <Text tone="muted" style={st.body}>
          This notebook is no longer here.
        </Text>
      </View>
    );
  }

  if (pages.page === "rename") {
    const next = draft.trim();
    return (
      <View style={st.sheet}>
        <SheetHeader title="Rename" onBack={pages.back} onClose={() => close()} testID="card-menu-rename" />
        <View style={st.body}>
          <TextField label="Notebook title" value={draft} onChangeText={setDraft} maxLength={TITLE_MAX_CHARS} autoFocus returnKeyType="done" testID="card-menu-rename-input" />
          <Button
            label="Save"
            disabled={!next || next === notebook.title}
            onPress={() => close(() => void actions.customize(notebook.id, { title: next }))}
            testID="card-menu-rename-save"
          />
          <Button label="Cancel" kind="ghost" onPress={pages.back} testID="card-menu-rename-cancel" />
        </View>
      </View>
    );
  }

  if (pages.page === "delete") {
    const remove = async () => {
      setBusy(true);
      setProblem(null);
      try {
        await actions.remove(notebook.id);
        close(() => toast(`“${title}” was deleted.`));
      } catch (error) {
        setProblem(errorMessage(error, "Couldn't delete the notebook."));
        setBusy(false);
      }
    };
    return (
      <View style={st.sheet}>
        <SheetHeader title="Delete notebook" onBack={pages.back} onClose={() => close()} testID="card-menu-delete" />
        <View style={st.body} accessibilityRole="alert">
          <Text variant="subheading">Delete “{title}”?</Text>
          <Text tone="muted">Its source links are removed. Your documents, notes and chats stay in your library.</Text>
          {problem ? (
            <Text tone="danger" testID="card-menu-delete-error">
              {problem}
            </Text>
          ) : null}
          <Button label="Delete" kind="destructive" feelAs="delete" busy={busy} onPress={() => void remove()} testID="card-menu-delete-confirm" />
          <Button label="Cancel" kind="ghost" disabled={busy} onPress={pages.back} testID="card-menu-delete-cancel" />
        </View>
      </View>
    );
  }

  return (
    <View style={st.sheet}>
      <SheetHeader title={title} onClose={() => close()} testID="card-menu" />
      <ScrollView>
        <ListRow icon="rename" label="Rename" chevron onPress={() => { setDraft(notebook.title); pages.push("rename"); }} testID="card-menu-rename-open" />
        <ListRow
          icon={notebook.featured ? "unpin" : "pin"}
          label={notebook.featured ? "Remove from featured" : "Pin to featured"}
          chevron={false}
          onPress={() => close(() => void actions.setFeatured(notebook.id, !notebook.featured))}
          testID="card-menu-feature"
        />
        <ListRow
          icon="copy"
          label="Copy notebook"
          detail="With its sources and notes"
          chevron={false}
          onPress={() =>
            close(() => {
              actions
                .copy(notebook)
                .then((copy) => {
                  toast("Notebook copied with its sources and notes.");
                  router.push({ pathname: "/notebook/[id]", params: { id: String(copy.id) } });
                })
                .catch((error: unknown) => toast(errorMessage(error, "Couldn't copy the notebook."), { error: true }));
            })
          }
          testID="card-menu-copy"
        />
        <ListRow icon="delete" label="Delete" danger chevron onPress={() => pages.push("delete")} testID="card-menu-delete-open" />
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles(() => ({
  sheet: { flexShrink: 1 },
  body: { padding: space[4], gap: space[3] },
}));
