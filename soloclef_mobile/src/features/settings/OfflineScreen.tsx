// More → Offline and storage (plan §5): what Keep offline holds on this
// phone, each with its size, a tap to open it and Remove; Remove all; and
// the automatic file cache (500 MB, the least recently used going first:
// Studio's files, the PDF page's originals, and the files handed to the
// share sheet, lib/files/download.ts) with how much it holds and Clear cache.
// Nothing here touches the server.
import { useEffect, useState } from "react";
import { ScrollView, View } from "react-native";

import { clearDownloads, downloadsBytes } from "../../lib/files/download";
import { CACHE_MAX_BYTES, cacheBytes, clearCache } from "../../lib/files/fileCache";
import { filesAvailable } from "../../lib/files/fs";
import { keptBytes, loadKept, removeAllKept, removeKept, useKeptItems } from "../../lib/files/kept";
import { KIND_LABELS } from "../../lib/studio/labels";
import { Button } from "../../ui/Button";
import { Header } from "../../ui/Header";
import { IconButton } from "../../ui/IconButton";
import { ListRow, ListSection } from "../../ui/ListRow";
import { Screen } from "../../ui/Screen";
import { Text } from "../../ui/Text";
import { makeStyles } from "../../ui/theme/ThemeProvider";
import { space } from "../../ui/theme/tokens";
import { useToast } from "../../ui/Toast";
import { openOutput } from "../studio/StudioPane";
import { formatBytes } from "../studio/OutputScreen";

export function OfflineScreen() {
  const st = useStyles();
  const toast = useToast();
  const items = useKeptItems();
  const [cache, setCache] = useState<number | null>(null);
  const [confirm, setConfirm] = useState<"all" | "cache" | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void loadKept();
  }, []);
  useEffect(() => {
    if (!filesAvailable()) return;
    void Promise.all([cacheBytes(), downloadsBytes()]).then(([cached, downloads]) => setCache(cached + downloads));
  }, [items, busy]);

  const run = async (what: "all" | "cache") => {
    setBusy(true);
    try {
      if (what === "all") await removeAllKept();
      else {
        await clearCache();
        await clearDownloads();
      }
      setConfirm(null);
      toast(what === "all" ? "Removed everything kept offline." : "The cache is clear.");
    } catch {
      toast("Couldn't remove the files.", { error: true });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen edges={["top", "bottom", "left", "right"]} testID="screen-you-offline">
      <Header title="Offline and storage" />
      <ScrollView contentContainerStyle={st.body}>
        {!filesAvailable() ? (
          <Text tone="muted" style={st.note} testID="offline-no-files">
            Files are kept on the phone only.
          </Text>
        ) : (
          <>
            <ListSection title={`Kept offline · ${formatBytes(keptBytes())}`}>
              {items.length === 0 ? (
                <Text tone="muted" style={st.note} testID="offline-kept-empty">
                  Nothing kept yet. Open a Studio output and tap Keep offline: its files stay here, outside the automatic cache, until you remove them.
                </Text>
              ) : (
                items.map((item) => (
                  <View key={item.artifactId} style={st.row}>
                    <View style={{ flex: 1 }}>
                      <ListRow icon="kept" label={item.title} detail={`${KIND_LABELS[item.kind] ?? item.kind} · ${formatBytes(item.bytes)}`} onPress={() => openOutput(item.notebookId, item.outputId)} testID={`offline-kept-${item.artifactId}`} />
                    </View>
                    <IconButton icon="delete" label={`Remove ${item.title} from this phone`} onPress={() => void removeKept(item.artifactId).then(() => toast("Removed."))} testID={`offline-remove-${item.artifactId}`} />
                  </View>
                ))
              )}
              {items.length ? (
                <View style={st.actions}>
                  {confirm === "all" ? (
                    <>
                      <Text variant="small">Remove everything kept offline from this phone?</Text>
                      <View style={st.buttons}>
                        <Button small kind="ghost" label="Cancel" onPress={() => setConfirm(null)} testID="offline-remove-all-cancel" />
                        <Button small kind="destructive" feelAs="delete" label="Remove all" busy={busy} onPress={() => void run("all")} testID="offline-remove-all-confirm" />
                      </View>
                    </>
                  ) : (
                    <Button small kind="outline" icon="delete" label="Remove all" onPress={() => setConfirm("all")} testID="offline-remove-all" />
                  )}
                </View>
              ) : null}
            </ListSection>
            <ListSection title="Automatic cache">
              <Text tone="muted" style={st.note} testID="offline-cache">
                Files the app downloaded to show or open something stay here, up to {formatBytes(CACHE_MAX_BYTES)}; the least recently used go first. Now: {cache === null ? "…" : formatBytes(cache)}.
              </Text>
              <View style={st.actions}>
                {confirm === "cache" ? (
                  <>
                    <Text variant="small">Clear the cache? Outputs download again when opened.</Text>
                    <View style={st.buttons}>
                      <Button small kind="ghost" label="Cancel" onPress={() => setConfirm(null)} testID="offline-clear-cancel" />
                      <Button small kind="destructive" feelAs="delete" label="Clear cache" busy={busy} onPress={() => void run("cache")} testID="offline-clear-confirm" />
                    </View>
                  </>
                ) : (
                  <Button small kind="outline" label="Clear cache" onPress={() => setConfirm("cache")} testID="offline-clear" />
                )}
              </View>
            </ListSection>
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

const useStyles = makeStyles(() => ({
  body: { paddingBottom: space[8] },
  note: { paddingHorizontal: space[4], paddingVertical: space[3] },
  row: { flexDirection: "row", alignItems: "center", paddingRight: space[2] },
  actions: { paddingHorizontal: space[4], paddingVertical: space[3], gap: space[2] },
  buttons: { flexDirection: "row", gap: space[2] },
}));
