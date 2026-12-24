// + on the Automations tab (the web's "Create via chat" and "Create
// manually"): describe it in a notebook's chat, where Soloclef drafts it on
// a card to check, change and create, or build it by hand. "In chat" is a second page of this
// sheet listing the notebooks (the most recently used first); the chosen one
// opens on Chat with the start of the request in the question box
// (features/chat/composerPrefill.ts), once the sheet has gone.
import { router } from "expo-router";
import { ScrollView, View } from "react-native";

import type { Notebook } from "../../lib/api/models";
import { APP_NAME } from "../../lib/appName/appName";
import { ListRow } from "../../ui/ListRow";
import { Loading } from "../../ui/Problem";
import type { SheetContentProps } from "../../ui/sheets/SheetHost";
import { SheetHeader } from "../../ui/sheets/Sheet";
import { useSheetPages } from "../../ui/sheets/SheetPages";
import { Text } from "../../ui/Text";
import { makeStyles } from "../../ui/theme/ThemeProvider";
import { space } from "../../ui/theme/tokens";
import { setComposerPrefill } from "../chat/composerPrefill";
import { notebookIcon } from "../notebooks/home/homeSections";
import { useNotebookChoices } from "./queries";

/** What the question box starts with when an automation is asked for in chat. */
export const CHAT_PREFILL = "Create an automation that ";

const byRecent = (a: Notebook, b: Notebook) => Date.parse(b.updated_at) - Date.parse(a.updated_at);

export function CreateAutomationSheet({ close }: SheetContentProps) {
  const st = useStyles();
  const pages = useSheetPages<"menu" | "chat">("menu");
  const notebooks = useNotebookChoices();
  if (pages.page === "chat") {
    const list = [...(notebooks.data ?? [])].sort(byRecent);
    return (
      <View style={st.sheet}>
        <SheetHeader title="Which notebook?" onBack={pages.back} onClose={() => close()} testID="create-automation-chat" />
        <Text variant="small" tone="muted" style={st.intro}>
          {APP_NAME} drafts it from what you describe, for you to check. It can use that notebook&apos;s sources.
        </Text>
        <Loading on={notebooks.isPending} />
        {notebooks.isSuccess && list.length === 0 ? (
          <Text tone="muted" style={st.intro} testID="create-automation-no-notebooks">
            No notebooks yet. Create one on the Notebooks tab first, or build the automation manually.
          </Text>
        ) : null}
        <ScrollView>
          {list.map((n) => (
            <ListRow
              key={n.id}
              label={`${notebookIcon(n)}  ${n.title || "Untitled notebook"}`}
              onPress={() =>
                close(() => {
                  setComposerPrefill(n.id, CHAT_PREFILL);
                  router.push({ pathname: "/notebook/[id]", params: { id: String(n.id), pane: "chat" } });
                })
              }
              testID={`create-automation-notebook-${n.id}`}
            />
          ))}
        </ScrollView>
      </View>
    );
  }
  return (
    <View>
      <SheetHeader title="Create an automation" onClose={() => close()} testID="create-automation" />
      <ListRow icon="chat" label="Describe it in chat" detail={`Say what you want in a notebook's chat; ${APP_NAME} drafts it for you to check`} onPress={() => pages.push("chat")} testID="create-automation-via-chat" />
      <ListRow icon="edit" label="Build it manually" detail="Name, tasks, schedule, models and settings" onPress={() => close(() => router.push("/automation/builder"))} testID="create-automation-manually" />
    </View>
  );
}

const useStyles = makeStyles(() => ({
  sheet: { maxHeight: "100%" },
  intro: { paddingHorizontal: space[4], paddingVertical: space[2] },
}));
