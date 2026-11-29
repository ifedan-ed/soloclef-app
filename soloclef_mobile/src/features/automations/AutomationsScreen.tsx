// The Automations tab (plan §2.6): the account's automations with their
// status, filtered All | Active | Paused | Archived, each with its actions by
// role; + creates one (in chat, or by hand); the empty state says both ways.
// Read access gates the whole tab, as on the web. Pull down to refresh.
import { useState } from "react";
import { FlatList, RefreshControl, View } from "react-native";

import { Empty, Loading, Problem } from "../../ui/Problem";
import { Header } from "../../ui/Header";
import { IconButton } from "../../ui/IconButton";
import { Button } from "../../ui/Button";
import { Screen } from "../../ui/Screen";
import { Segmented } from "../../ui/Segmented";
import { Text } from "../../ui/Text";
import { makeStyles } from "../../ui/theme/ThemeProvider";
import { usePullRefresh } from "../../ui/usePullRefresh";
import { gutter, space } from "../../ui/theme/tokens";
import { router } from "expo-router";
import { openSheet } from "../sheets/catalog";
import { AutomationRow } from "./AutomationRow";
import { AUTOMATIONS_EMPTY_LINE, countLine } from "./lib/words";
import type { AutomationStatus, AutomationSummary } from "./model";
import { useAutomationsList } from "./queries";

type Filter = "all" | AutomationStatus;

/** The rows a filter keeps (the web shows all three statuses in one table; the phone adds the filter). */
export function filterAutomations(items: readonly AutomationSummary[], filter: Filter): AutomationSummary[] {
  return filter === "all" ? [...items] : items.filter((a) => a.status === filter);
}

export function AutomationsScreen() {
  const st = useStyles();
  const list = useAutomationsList();
  const [filter, setFilter] = useState<Filter>("all");
  const items = list.data?.items ?? [];
  const shown = filterAutomations(items, filter);
  const loading = list.scope.loading || (list.isPending && list.scope.ready);
  // The saved list shows at once and is read again quietly; the spinner is for a pull only (ui/usePullRefresh.ts).
  const pull = usePullRefresh(list.refetch);
  const open = (a: AutomationSummary) => router.push({ pathname: "/automation/[id]", params: { id: String(a.id) } });
  return (
    <Screen testID="screen-automations">
      <Header
        large
        title="Automations"
        subtitle={list.data ? countLine(list.data.total) : undefined}
        right={<IconButton icon="plus" label="Create an automation" onPress={() => openSheet("create-automation")} testID="automations-create" />}
      />
      <Segmented<Filter>
        value={filter}
        onChange={setFilter}
        label="Show automations"
        style={st.filter}
        testID="automations-filter"
        options={[
          { value: "all", label: "All", testID: "automations-filter-all" },
          { value: "active", label: "Active", testID: "automations-filter-active" },
          { value: "paused", label: "Paused", testID: "automations-filter-paused" },
          { value: "archived", label: "Archived", testID: "automations-filter-archived" },
        ]}
      />
      {list.error || list.scope.error ? <Problem error={list.error ?? list.scope.error} fallback="Couldn't load automations." onRetry={() => void list.refetch()} testID="automations-error" /> : null}
      <Loading on={loading} testID="automations-loading" />
      <FlatList
        data={shown}
        keyExtractor={(a) => String(a.id)}
        contentContainerStyle={st.list}
        refreshControl={<RefreshControl refreshing={pull.refreshing} onRefresh={pull.onRefresh} />}
        renderItem={({ item }) => (
          <AutomationRow automation={item} onOpen={() => open(item)} onActions={() => openSheet("automation-menu", { automation: item })} />
        )}
        ListEmptyComponent={
          list.isSuccess ? (
            items.length === 0 ? (
              <Empty
                icon="automation"
                title="No automations yet"
                testID="automations-empty"
                actions={
                  <>
                    <Button small label="Create via chat" onPress={() => openSheet("create-automation")} testID="automations-empty-chat" />
                    <Button small kind="secondary" label="Create manually" onPress={() => router.push("/automation/builder")} testID="automations-empty-manual" />
                  </>
                }
              >
                {AUTOMATIONS_EMPTY_LINE}
              </Empty>
            ) : (
              <View style={st.none} testID="automations-filter-empty">
                <Text tone="muted">No {filter} automations.</Text>
              </View>
            )
          ) : null
        }
      />
    </Screen>
  );
}

const useStyles = makeStyles(() => ({
  filter: { marginHorizontal: gutter, marginVertical: space[2] },
  list: { paddingBottom: space[8] },
  none: { padding: gutter, alignItems: "center" },
}));
