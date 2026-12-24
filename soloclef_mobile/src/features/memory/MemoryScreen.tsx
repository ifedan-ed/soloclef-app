// More → Memory (plan §2.4): the Markdown document the chat's memory tool
// keeps about you, edited as the website's editor panel edits it: Write (the
// toolbar on the keyboard) or Preview, the length against the server's
// limits under the title (near the soft limit: a warning; over the hard one:
// Save is off, as the server would refuse it), Save (one request, never
// queued), and the … menu with Copy and Reset. Any text is accepted (the
// server files what is outside a heading under "## Notes" and the box then
// shows what it stored); a refused save says the server's sentence and keeps
// the text. Unsaved text counts as busy, so no
// over-the-air update restarts the app under it; it is not kept once the
// page is left (memory is not in the outbox's list, plan §3.3).
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Keyboard, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { failureText } from "../../lib/api/errors";
import { APP_NAME } from "../../lib/appName/appName";
import { setBusy } from "../../lib/busy/busy";
import { useOnline } from "../../lib/net/net";
import { Button } from "../../ui/Button";
import { Header } from "../../ui/Header";
import { IconButton } from "../../ui/IconButton";
import { KeyboardRoom } from "../../ui/KeyboardRoom";
import { useColumn } from "../../ui/layout/useWide";
import { Markdown } from "../../ui/markdown/Markdown";
import { Screen } from "../../ui/Screen";
import { Segmented } from "../../ui/Segmented";
import { Text } from "../../ui/Text";
import { makeStyles } from "../../ui/theme/ThemeProvider";
import { gutter, radius, space } from "../../ui/theme/tokens";
import { useToast } from "../../ui/Toast";
import { useDelayedFlag } from "../../ui/useDelayedFlag";
import { MarkdownField } from "../notes/editor/MarkdownField";
import { openSheet } from "../sheets/catalog";
import { useAccountScope } from "../settings/account";
import { MEMORY_TITLE, memoryLimitState, memoryQueryKey, readMemory, saveMemory, type Memory } from "./memoryApi";

type Mode = "write" | "preview";

export function MemoryScreen() {
  const st = useStyles();
  // The toolbar's padding for the home indicator goes behind the keyboard (MarkdownField.tsx's ToolbarDock).
  const { bottom } = useSafeAreaInsets();
  const column = useColumn();
  const toast = useToast();
  const online = useOnline();
  const client = useQueryClient();
  const { accountId } = useAccountScope();
  const queryKey = memoryQueryKey(accountId ?? "-");
  const memory = useQuery({ queryKey, queryFn: readMemory, enabled: !!accountId });
  const [mode, setMode] = useState<Mode>("write");
  // null: nothing typed yet, the server's text shows.
  const [text, setText] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const loading = useDelayedFlag(memory.isPending);
  const served = memory.data?.memory_md ?? "";
  const shown = text ?? served;
  const dirty = text !== null && text !== served;
  const limit = memoryLimitState(shown.length, memory.data?.limits);
  const title = MEMORY_TITLE;
  const testID = "screen-you-memory";

  useEffect(() => {
    setBusy("memory", dirty);
    return () => setBusy("memory", false);
  }, [dirty]);

  const replace = (next: Memory) => {
    client.setQueryData<Memory>(queryKey, next);
    setText(null);
    setProblem(null);
  };

  const save = async () => {
    if (!dirty || limit.overLimit || !online) return;
    setSaving(true);
    setProblem(null);
    try {
      replace(await saveMemory(shown));
      toast("Memory saved");
    } catch (e) {
      setProblem(failureText(e, "Couldn't save the memory."));
    } finally {
      setSaving(false);
    }
  };

  const canSave = dirty && !limit.overLimit && online && !saving;
  return (
    <Screen edges={["top", "left", "right"]} testID={testID}>
      <Header
        title={title}
        subtitle={`What ${APP_NAME} remembers about you`}
        right={
          <>
            {dirty ? <Button small label="Save" icon="check" disabled={!canSave} busy={saving} onPress={() => void save()} testID="memory-save" feelAs="approve" /> : null}
            <IconButton
              icon="ellipsis"
              label="Memory options"
              disabled={!memory.data}
              onPress={() => openSheet("memory-menu", { text: shown, onReplaced: replace })}
              testID="memory-menu-open"
            />
          </>
        }
        testID="memory-header"
      />
      {!memory.data ? (
        <View style={st.message} testID="memory-loading">
          {memory.error ? (
            <>
              <Text tone="danger">{`The memory couldn't be opened. ${failureText(memory.error, "")}`.trim()}</Text>
              <Button small kind="outline" icon="refresh" label="Try again" onPress={() => void memory.refetch()} testID="memory-retry" />
            </>
          ) : loading ? (
            <Text tone="muted">Opening the memory…</Text>
          ) : null}
        </View>
      ) : (
        <KeyboardRoom offset={-bottom}>
          <View style={[st.fill, column]}>
            <View style={st.top}>
              <Segmented<Mode>
                value={mode}
                onChange={(m) => {
                  if (m === "preview") Keyboard.dismiss();
                  setMode(m);
                }}
                label="Write or preview the memory"
                options={[
                  { value: "write", label: "Write", testID: "memory-mode-write" },
                  { value: "preview", label: "Preview", testID: "memory-mode-preview" },
                ]}
                testID="memory-mode"
              />
              <Text variant="caption" tone={limit.level === "error" ? "danger" : limit.level === "warning" ? "warning" : "muted"} accessibilityLiveRegion="polite" testID="memory-length">
                {limit.label}
              </Text>
              {dirty && !online ? (
                <Text variant="caption" tone="warning" testID="memory-offline">
                  {"No connection: Save when you're back online. Your text stays while this page is open."}
                </Text>
              ) : null}
              {problem ? (
                <View style={st.problem} accessibilityRole="alert" testID="memory-problem">
                  <Text variant="small">{`The server didn't take this save: ${problem.replace(/\.$/, "")}. Your text is kept.`}</Text>
                </View>
              ) : null}
            </View>
            {mode === "write" ? (
              <MarkdownField
                value={shown}
                onChange={(next) => setText(next)}
                placeholder={`What ${APP_NAME} should remember about you, in any form. Text outside a ## heading is kept under ## Notes.`}
                accessibilityLabel={`${title}, in Markdown`}
                testID="memory-body"
              />
            ) : (
              <ScrollView contentContainerStyle={st.preview} testID="memory-preview">
                {shown.trim() ? <Markdown text={shown} showHtml testID="memory-markdown" /> : <Text tone="muted">Nothing remembered yet.</Text>}
              </ScrollView>
            )}
          </View>
        </KeyboardRoom>
      )}
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1 },
  message: { padding: gutter, gap: space[3], alignItems: "flex-start" },
  top: { paddingHorizontal: gutter, paddingTop: space[2], gap: space[2] },
  preview: { padding: gutter, paddingBottom: space[10] },
  problem: { borderRadius: radius.md, padding: space[3], borderWidth: 1, borderColor: c.dangerText, backgroundColor: c.panel },
}));
