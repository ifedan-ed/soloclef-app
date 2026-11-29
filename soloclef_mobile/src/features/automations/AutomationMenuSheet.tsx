// An automation's actions (the web's row menu and detail header): Pause or
// Resume (not for an archived one), Edit, Triggers, Archive or Restore (the
// app's: lib/words.ts, archiveWords), and Delete. Archive and Delete ask
// first on a page of this sheet (never a system alert). Every automation is
// the account's own, so every action is offered.
import { router } from "expo-router";
import { useState } from "react";
import { View } from "react-native";

import { errorMessage } from "../../lib/api/errors";
import { Button } from "../../ui/Button";
import { ListRow } from "../../ui/ListRow";
import type { SheetContentProps } from "../../ui/sheets/SheetHost";
import { SheetHeader } from "../../ui/sheets/Sheet";
import { useSheetPages } from "../../ui/sheets/SheetPages";
import { Text } from "../../ui/Text";
import { makeStyles } from "../../ui/theme/ThemeProvider";
import { space } from "../../ui/theme/tokens";
import { archiveWords, toggleWords } from "./lib/words";
import type { AutomationSummary } from "./model";
import { useAutomationMutations } from "./queries";

export type AutomationMenuProps = {
  automation: Pick<AutomationSummary, "id" | "name" | "status">;
  /** The sheet was opened from the automation's own page: Edit and Triggers are a tap away there already, and Delete goes back. */
  onPage?: boolean;
};

export function AutomationMenuSheet({ props, close }: SheetContentProps<AutomationMenuProps>) {
  const st = useStyles();
  const { automation } = props;
  const pages = useSheetPages<"menu" | "delete" | "archive">("menu");
  const { setStatus, remove } = useAutomationMutations();
  const [error, setError] = useState<string | null>(null);
  const toggle = toggleWords(automation.status);
  const archive = archiveWords(automation.status);

  if (pages.page === "archive") {
    const confirm = async () => {
      setError(null);
      try {
        await setStatus.mutateAsync({ id: automation.id, status: "archived", from: automation.status });
        close();
      } catch (e) {
        setError(errorMessage(e, "Failed to update automation"));
      }
    };
    return (
      <View>
        <SheetHeader title="Archive this automation?" onBack={pages.back} onClose={() => close()} testID="automation-archive" />
        <View style={st.body}>
          <Text tone="muted">
            <Text variant="label">{automation.name}</Text> stops: its triggers no longer fire, and a run waiting or running is cancelled. It stays under Archived with its runs, and Restore brings it back paused.
          </Text>
          {error ? (
            <Text tone="danger" accessibilityRole="alert" testID="automation-archive-error">
              {error}
            </Text>
          ) : null}
          <View style={st.row}>
            <Button label="Cancel" kind="secondary" disabled={setStatus.isPending} onPress={() => close()} style={st.grow} testID="automation-archive-cancel" />
            <Button label={setStatus.isPending ? "Archiving…" : "Archive"} kind="primary" busy={setStatus.isPending} onPress={() => void confirm()} style={st.grow} testID="automation-archive-ok" />
          </View>
        </View>
      </View>
    );
  }

  if (pages.page === "delete") {
    const confirm = async () => {
      setError(null);
      try {
        await remove.mutateAsync({ id: automation.id });
        close(() => {
          if (props.onPage) router.back();
        });
      } catch (e) {
        setError(errorMessage(e, "Failed to delete automation"));
      }
    };
    return (
      <View>
        <SheetHeader title="Delete this automation?" onBack={pages.back} onClose={() => close()} testID="automation-delete" />
        <View style={st.body}>
          <Text tone="muted">
            <Text variant="label">{automation.name}</Text> and all of its triggers and run history will be removed. This cannot be undone.
          </Text>
          {error ? (
            <Text tone="danger" accessibilityRole="alert" testID="automation-delete-error">
              {error}
            </Text>
          ) : null}
          <View style={st.row}>
            <Button label="Cancel" kind="secondary" disabled={remove.isPending} onPress={() => close()} style={st.grow} testID="automation-delete-cancel" />
            <Button label={remove.isPending ? "Deleting…" : "Delete"} kind="destructive" feelAs="delete" busy={remove.isPending} onPress={() => void confirm()} style={st.grow} testID="automation-delete-ok" />
          </View>
        </View>
      </View>
    );
  }
  return (
    <View>
      <SheetHeader title={automation.name} onClose={() => close()} testID="automation-menu" />
      {toggle ? (
        <ListRow
          icon={toggle.icon}
          label={toggle.label}
          detail={toggle.next === "paused" ? "Its triggers stop firing until it is resumed" : "Its triggers fire again"}
          chevron={false}
          onPress={() => close(() => setStatus.mutate({ id: automation.id, status: toggle.next }))}
          testID="automation-menu-toggle"
        />
      ) : null}
      {!props.onPage ? <ListRow icon="edit" label="Edit" onPress={() => close(() => router.push({ pathname: "/automation/builder", params: { id: String(automation.id) } }))} testID="automation-menu-edit" /> : null}
      {!props.onPage ? <ListRow icon="schedule" label="Triggers" onPress={() => close(() => router.push({ pathname: "/automation/[id]/triggers", params: { id: String(automation.id) } }))} testID="automation-menu-triggers" /> : null}
      {archive ? (
        <ListRow
          icon={archive.icon}
          label={archive.label}
          detail={archive.detail}
          chevron={archive.next === "archived"}
          onPress={() => (archive.next === "archived" ? pages.push("archive") : close(() => setStatus.mutate({ id: automation.id, status: archive.next, from: automation.status })))}
          testID="automation-menu-archive"
        />
      ) : null}
      <ListRow icon="delete" label="Delete" danger chevron={false} onPress={() => pages.push("delete")} testID="automation-menu-delete" />
    </View>
  );
}

const useStyles = makeStyles(() => ({
  body: { padding: space[4], gap: space[3] },
  row: { flexDirection: "row", gap: space[2], paddingTop: space[1] },
  grow: { flex: 1 },
  none: { padding: space[4] },
}));
