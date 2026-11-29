// An automation (plan §2.6): its name and status, description, the actions
// its role allows (Edit, Pause or Resume, or Restore for an archived one;
// the rest under …), its definition in words, its
// triggers with their switches and next fire, and its recent runs, live. On
// a wide screen (an iPad) the triggers sit in a second column, as on the
// web. Pull down to refresh.
import { router, useIsFocused } from "expo-router";
import { RefreshControl, ScrollView, View } from "react-native";

import { Button } from "../../ui/Button";
import { Header } from "../../ui/Header";
import { Notice } from "../../ui/Notice";
import { IconButton } from "../../ui/IconButton";
import { Empty, Loading, Problem } from "../../ui/Problem";
import { Screen } from "../../ui/Screen";
import { Text } from "../../ui/Text";
import { makeStyles } from "../../ui/theme/ThemeProvider";
import { usePullRefresh } from "../../ui/usePullRefresh";
import { gutter, space } from "../../ui/theme/tokens";
import { openSheet } from "../sheets/catalog";
import { DefinitionCard } from "./DefinitionCard";
import { useWide } from "./lib/layout";
import { archiveWords, toggleWords } from "./lib/words";
import { useAutomation, useAutomationMutations, useAutomationRuns, useNotebookChoices } from "./queries";
import { RunsCard } from "./RunsCard";
import { AutomationStatusPill } from "./StatusPills";
import { TriggersCard } from "./TriggersCard";

export function AutomationScreen({ automationId }: { automationId: number }) {
  const st = useStyles();
  const focused = useIsFocused();
  const wide = useWide();
  const automation = useAutomation(automationId);
  const runs = useAutomationRuns(automationId, focused);
  const notebooks = useNotebookChoices();
  const { setStatus } = useAutomationMutations();
  const a = automation.data;
  const valid = Number.isInteger(automationId) && automationId > 0;
  const toggle = a ? toggleWords(a.status) : null;
  const restore = a && a.status === "archived" ? archiveWords(a.status) : null;
  const refresh = () => Promise.all([automation.refetch(), runs.refetch()]);
  // Read again quietly when the page opens or resyncs; the spinner is for a pull only (ui/usePullRefresh.ts).
  const pull = usePullRefresh(refresh);
  const edit = () => router.push({ pathname: "/automation/builder", params: { id: String(automationId) } });
  return (
    <Screen edges={["top", "bottom", "left", "right"]} testID="screen-automation">
      <Header
        title={a?.name ?? "Automation"}
        right={a ? <IconButton icon="ellipsis" label="Automation actions" onPress={() => openSheet("automation-menu", { automation: a, onPage: true })} testID="automation-actions" /> : undefined}
      />
      {!valid || (automation.isError && !a) ? (
        <Empty icon="warning" title="Automation not found" testID="automation-not-found" actions={<Button small kind="secondary" label="Retry" icon="refresh" onPress={() => void refresh()} testID="automation-retry" />}>
          This automation doesn&apos;t exist or you don&apos;t have access to it.
        </Empty>
      ) : (
        <ScrollView contentContainerStyle={st.body} refreshControl={<RefreshControl refreshing={pull.refreshing} onRefresh={pull.onRefresh} />}>
          <Loading on={automation.isPending} testID="automation-loading" />
          {automation.error && a ? <Problem error={automation.error} fallback="Couldn't refresh this automation." onRetry={() => void refresh()} testID="automation-stale" /> : null}
          {a ? (
            <>
              <View style={st.top}>
                <View style={st.titleRow}>
                  <AutomationStatusPill status={a.status} testID="automation-status" />
                  <Text variant="caption" tone="muted">
                    Version {a.version}
                  </Text>
                </View>
                {a.description ? (
                  <Text tone="muted" testID="automation-description">
                    {a.description}
                  </Text>
                ) : null}
                <View style={st.actions}>
                  <Button small kind="secondary" icon="edit" label="Edit" onPress={edit} testID="automation-edit" />
                  {toggle ? <Button small kind="secondary" icon={toggle.icon} label={toggle.label} busy={setStatus.isPending} onPress={() => setStatus.mutate({ id: a.id, status: toggle.next })} testID="automation-toggle" /> : null}
                  {restore ? <Button small kind="secondary" icon={restore.icon} label={restore.label} busy={setStatus.isPending} onPress={() => setStatus.mutate({ id: a.id, status: restore.next, from: a.status })} testID="automation-restore" /> : null}
                </View>
                {a.status === "archived" ? (
                  <Notice title="Archived" testID="automation-archived">
                    Kept as history: its triggers don&apos;t fire. Restore brings it back paused.
                  </Notice>
                ) : null}
              </View>
              <View style={[st.columns, wide && st.wide]}>
                <View style={[st.column, wide && st.main]}>
                  <DefinitionCard definition={a.definition} notebooks={notebooks.data} />
                  <RunsCard automationId={a.id} runs={runs.runs} total={runs.total} loading={runs.isPending} error={runs.error} triggers={a.triggers} />
                </View>
                <View style={[st.column, wide && st.side]}>
                  <TriggersCard automationId={a.id} triggers={a.triggers ?? []} />
                </View>
              </View>
            </>
          ) : null}
        </ScrollView>
      )}
    </Screen>
  );
}

const useStyles = makeStyles(() => ({
  body: { padding: gutter, gap: space[3], paddingBottom: space[8] },
  top: { gap: space[2] },
  titleRow: { flexDirection: "row", alignItems: "center", gap: space[2] },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  columns: { gap: space[3] },
  wide: { flexDirection: "row", alignItems: "flex-start" },
  column: { gap: space[3] },
  main: { flex: 2, minWidth: 0 },
  side: { flex: 1, minWidth: 0 },
}));
