// More → Activity log (plan §2.9, the web's Task Logs page): the
// summary of the last 24 hours (total, running, success rate, recent
// failures), filters by level, status and words in the message, the log
// entries newest first, and each entry's detail (its metadata, Delete) on a
// sheet. Select picks several entries to delete at once, as the web's table
// does with its row checkboxes. Refresh reads both again.
import { useMemo, useState } from "react";
import { Pressable, View } from "react-native";

import { dateTime } from "../../../lib/format/dates";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { Field } from "../../../ui/Field";
import { Icon, type IconName } from "../../../ui/Icon";
import { Pill } from "../../../ui/Pill";
import { Empty } from "../../../ui/Problem";
import { Select } from "../../../ui/Select";
import { Text } from "../../../ui/Text";
import { useToast } from "../../../ui/Toast";
import { makeStyles, useTheme } from "../../../ui/theme/ThemeProvider";
import { radius, space } from "../../../ui/theme/tokens";
import { openSheet } from "../../sheets/catalog";
import { settingsApi, type LogRead } from "../api";
import { useInvalidateSettings, useLogs, useLogSummary } from "../queries";
import { LOG_LEVELS, LOG_STATUSES, successRate } from "../rules";
import { PageFooter, SettingsPage } from "../SettingsPage";

/** The web reads the latest 200 (its default page); the phone the same. docs/limits.md, "Mirrored from the server". */
export const LOGS_LIMIT = 200;

const LEVEL_ICON: Record<string, IconName> = { DEBUG: "bug", INFO: "info", WARNING: "warning", ERROR: "alert", CRITICAL: "zap" };
const STATUS_TONE: Record<string, "muted" | "success" | "danger" | "brand"> = { IN_PROGRESS: "brand", SUCCESS: "success", FAILED: "danger" };

const ANY = "";

export function ActivityScreen() {
  const st = useStyles();
  const { colors } = useTheme();
  const [level, setLevel] = useState(ANY);
  const [status, setStatus] = useState(ANY);
  const [words, setWords] = useState("");
  const logs = useLogs({ level: level || undefined, status: status || undefined });
  const summary = useLogSummary();
  const list = useMemo(() => {
    const q = words.trim().toLowerCase();
    const all = logs.data ?? [];
    return q ? all.filter((l) => l.message.toLowerCase().includes(q) || (l.source ?? "").toLowerCase().includes(q) || String(l.log_metadata?.task_name ?? "").toLowerCase().includes(q)) : all;
  }, [logs.data, words]);
  const refresh = () => Promise.all([logs.refetch(), summary.refetch()]);
  const toast = useToast();
  const invalidate = useInvalidateSettings();
  // Several entries at once (the web's row checkboxes and "Delete selected"): only what is shown can be picked.
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<Set<number>>(() => new Set());
  const [deleting, setDeleting] = useState(false);
  const shown = new Set(list.map((l) => l.id));
  const chosen = [...picked].filter((id) => shown.has(id));
  const toggle = (id: number) =>
    setPicked((now) => {
      const next = new Set(now);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const stopSelecting = () => {
    setSelecting(false);
    setPicked(new Set());
  };
  const deleteChosen = async (ids: number[]) => {
    setDeleting(true);
    const results = await Promise.allSettled(ids.map((id) => settingsApi.deleteLog(id)));
    const failed = results.filter((r) => r.status === "rejected").length;
    // The web's words (logs page, handleDeleteRows).
    if (failed) toast("Some logs could not be deleted", { error: true });
    else toast(`Successfully deleted ${ids.length} log(s)`);
    setDeleting(false);
    stopSelecting();
    void invalidate("logs");
    void invalidate("logs-summary");
  };
  const confirmDelete = () =>
    openSheet("confirm", {
      title: chosen.length === 1 ? "Delete 1 log entry?" : `Delete ${chosen.length} log entries?`,
      body: "They are removed from your activity log. This cannot be undone.",
      confirmLabel: "Delete",
      destructive: true,
      onConfirm: () => void deleteChosen(chosen),
      testID: "activity-delete",
    });
  const s = summary.data;
  const stats = s
    ? [
        { label: "Total logs", value: String(s.total_logs), note: `Last ${s.time_window_hours} hours`, icon: "automations" as IconName, color: colors.fg },
        { label: "Active tasks", value: String(s.active_tasks.length), note: "Currently running", icon: "clock" as IconName, color: colors.brandText },
        { label: "Success rate", value: `${successRate(s)}%`, note: `${s.by_status.SUCCESS || 0} successful`, icon: "success" as IconName, color: colors.successText },
        { label: "Recent failures", value: String(s.recent_failures.length), note: "Need attention", icon: "alert" as IconName, color: colors.dangerText },
      ]
    : [];
  return (
    <SettingsPage
      title="Activity log"
      testID="screen-settings-activity"
      error={logs.error}
      onRetry={refresh}
      loading={logs.isPending && !logs.data}
      onRefresh={refresh}
      keyboard
      right={<Button small kind="ghost" icon="refresh" label="Refresh" onPress={refresh} testID="activity-refresh" />}
      fallback="Error loading logs"
      footer={
        selecting ? (
          <PageFooter testID="activity-select-footer">
            <Button label="Cancel" kind="ghost" onPress={stopSelecting} testID="activity-select-cancel" />
            <Button label={chosen.length ? `Delete ${chosen.length}` : "Delete"} kind="destructive" icon="delete" feelAs="delete" busy={deleting} disabled={!chosen.length} onPress={confirmDelete} style={st.grow} testID="activity-delete-selected" />
          </PageFooter>
        ) : undefined
      }
    >
      {s ? (
        <View style={st.stats} testID="activity-summary">
          {stats.map((stat) => (
            <View key={stat.label} style={[st.stat, { borderColor: colors.border, backgroundColor: colors.card }]} accessibilityLabel={`${stat.label}: ${stat.value}, ${stat.note}`}>
              <View style={st.statHead}>
                <Text variant="caption" tone="muted" style={st.grow}>
                  {stat.label}
                </Text>
                <Icon name={stat.icon} size={14} color={stat.color} />
              </View>
              <Text variant="heading" style={{ color: stat.color }}>
                {stat.value}
              </Text>
              <Text variant="caption" tone="muted">
                {stat.note}
              </Text>
            </View>
          ))}
        </View>
      ) : summary.error ? (
        <Text variant="small" tone="danger">
          Failed to load summary
        </Text>
      ) : null}
      <Field label="Search" placeholder="Filter by message…" value={words} onChangeText={setWords} autoCapitalize="none" autoCorrect={false} clearButtonMode="while-editing" testID="activity-search" />
      <View style={st.filters}>
        <View style={st.grow}>
          <Select label="Level" options={[{ value: ANY, label: "Any level" }, ...LOG_LEVELS.map((l) => ({ value: l, label: l }))]} value={level} onChange={setLevel} testID="activity-level" />
        </View>
        <View style={st.grow}>
          <Select label="Status" options={[{ value: ANY, label: "Any status" }, ...LOG_STATUSES.map((v) => ({ value: v, label: v.replace("_", " ") }))]} value={status} onChange={setStatus} testID="activity-status" />
        </View>
      </View>
      <View style={st.countRow}>
        <Text variant="caption" tone="muted" testID="activity-count" style={st.grow}>
          {list.length === 1 ? "1 entry" : `${list.length} entries`}
          {(logs.data?.length ?? 0) >= LOGS_LIMIT ? ` (the latest ${LOGS_LIMIT})` : ""}
          {selecting ? ` · ${chosen.length} selected` : ""}
        </Text>
        {list.length ? (
          selecting ? (
            <Button small kind="ghost" label={chosen.length === list.length ? "Select none" : "Select all"} onPress={() => setPicked(chosen.length === list.length ? new Set() : new Set(list.map((l) => l.id)))} testID="activity-select-all" />
          ) : (
            <Button small kind="ghost" icon="checked" label="Select" onPress={() => setSelecting(true)} testID="activity-select" />
          )
        ) : null}
      </View>
      {list.length ? list.map((log) => <LogRow key={log.id} log={log} selecting={selecting} picked={picked.has(log.id)} onToggle={() => toggle(log.id)} />) : <Empty testID="activity-empty">No logs found</Empty>}
    </SettingsPage>
  );
}

function LogRow({ log, selecting, picked, onToggle }: { log: LogRead; selecting: boolean; picked: boolean; onToggle: () => void }) {
  const st = useStyles();
  const { colors } = useTheme();
  const taskName = typeof log.log_metadata?.task_name === "string" ? log.log_metadata.task_name : null;
  const tone = STATUS_TONE[log.status] ?? "muted";
  const levelColor = log.level === "ERROR" || log.level === "CRITICAL" ? colors.dangerText : log.level === "WARNING" ? colors.warningText : colors.mutedFg;
  return (
    <Pressable
      testID={`log-${log.id}`}
      accessibilityRole={selecting ? "checkbox" : "button"}
      aria-checked={selecting ? picked : undefined}
      accessibilityLabel={`${log.level}, ${log.status.replace("_", " ")}, ${log.source || "System"}: ${log.message}`}
      accessibilityHint={selecting ? undefined : "Opens the log entry"}
      onPress={selecting ? onToggle : () => openSheet("log", { log })}
      style={({ pressed }) => [st.log, { borderColor: picked ? colors.brand : colors.border, backgroundColor: pressed ? colors.muted : colors.card }]}
    >
      <View style={st.logHead}>
        {selecting ? <Icon name={picked ? "checked" : "unchecked"} size={18} color={picked ? colors.brandText : colors.mutedFg} /> : null}
        <Icon name={LEVEL_ICON[log.level] ?? "info"} size={16} color={levelColor} />
        <Text variant="caption" style={{ color: levelColor }}>
          {log.level}
        </Text>
        <Pill label={log.status.replace("_", " ")} tone={tone} />
        <Text variant="caption" tone="muted" numberOfLines={1} style={st.grow}>
          {log.source || "System"}
        </Text>
        <Text variant="caption" tone="muted">
          {dateTime(log.created_at)}
        </Text>
      </View>
      {taskName ? (
        <Text variant="caption" tone="muted" numberOfLines={1} style={st.mono}>
          {taskName}
        </Text>
      ) : null}
      <Text variant="small" numberOfLines={2}>
        {log.message}
      </Text>
    </Pressable>
  );
}

export { Card };

const useStyles = makeStyles(() => ({
  stats: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  stat: { flexBasis: "47%", flexGrow: 1, borderWidth: 1, borderRadius: radius.md, padding: space[3], gap: 2 },
  statHead: { flexDirection: "row", alignItems: "center", gap: space[1] },
  grow: { flex: 1, minWidth: 0 },
  filters: { flexDirection: "row", gap: space[2] },
  countRow: { flexDirection: "row", alignItems: "center", gap: space[2] },
  log: { borderWidth: 1, borderRadius: radius.md, padding: space[3], gap: space[1] },
  logHead: { flexDirection: "row", alignItems: "center", gap: space[2] },
  mono: { fontFamily: "monospace" },
}));
