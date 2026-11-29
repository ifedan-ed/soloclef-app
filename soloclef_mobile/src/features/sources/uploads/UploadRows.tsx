// What is on its way to this notebook (lib/uploads/uploadQueue.ts): the line
// "Uploading 2 of 5 · 43%" with its bar, then a row per file with its size,
// its state, Cancel while it waits or goes, Try again when it failed, Send
// now for a large resend waiting for Wi-Fi, and Clear once everything has
// landed. Read out politely as the line changes.
import { View } from "react-native";

import { formatBytes } from "../../../lib/files/bytes";
import { cancelUpload, clearFinished, retryUpload, sendOnMobileData, type UploadItem } from "../../../lib/uploads/uploadQueue";
import { uploadsLine, useUploads } from "../../../lib/uploads/useUploads";
import { Button } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { IconButton } from "../../../ui/IconButton";
import { ProgressBar } from "../../../ui/ProgressBar";
import { Text } from "../../../ui/Text";
import { makeStyles, useTheme } from "../../../ui/theme/ThemeProvider";
import { gutter, radius, space } from "../../../ui/theme/tokens";

export function statusWords(it: UploadItem): string {
  switch (it.status) {
    case "queued":
      if (it.waitingForWifi) return "Waiting for Wi-Fi to send it again";
      if (it.lastStatus !== undefined) return `Waiting to try again (the server answered ${it.lastStatus})`;
      return "Waiting";
    case "uploading":
      return it.total > 0 ? `${Math.min(99, Math.round((it.sent / it.total) * 100))}%` : "Uploading";
    case "done":
      return "Uploaded; being indexed";
    case "failed":
      return it.error ?? "Failed";
    case "cancelled":
      return "Cancelled";
  }
}

export function UploadRows({ notebookId }: { notebookId: number }) {
  const st = useStyles();
  const { colors } = useTheme();
  const items = useUploads(notebookId);
  if (!items.length) return null;
  const line = uploadsLine(items);
  const current = items.find((it) => it.status === "uploading");
  const pct = current && current.total > 0 ? (current.sent / current.total) * 100 : 0;
  const finished = items.some((it) => it.status === "done" || it.status === "failed" || it.status === "cancelled");
  return (
    <View style={st.box} testID="upload-rows">
      <View style={st.head}>
        <Icon name="cloudUpload" size={18} color={colors.mutedFg} />
        <Text variant="label" style={st.line} accessibilityLiveRegion="polite" testID="upload-line">
          {line ?? "Uploads"}
        </Text>
        {finished ? <Button small kind="ghost" label="Clear" onPress={() => void clearFinished(notebookId)} testID="upload-clear" /> : null}
      </View>
      {line ? <ProgressBar value={pct} label={line} style={st.bar} testID="upload-progress" /> : null}
      {items.map((it) => (
        <View key={it.id} style={st.row} testID={`upload-${it.id}`}>
          <View style={st.text}>
            <Text variant="small" numberOfLines={1}>
              {it.file.relativePath ?? it.file.name}
            </Text>
            <Text variant="caption" tone={it.status === "failed" ? "danger" : "muted"} numberOfLines={2} testID={`upload-${it.id}-status`}>
              {[formatBytes(it.file.size), statusWords(it)].filter(Boolean).join(" · ")}
            </Text>
          </View>
          {it.status === "queued" && it.waitingForWifi ? (
            <Button small kind="ghost" label="Send now" accessibilityHint={`Sends ${it.file.name} on mobile data now`} onPress={() => void sendOnMobileData(it.id)} testID={`upload-${it.id}-send-now`} />
          ) : null}
          {it.status === "queued" || it.status === "uploading" ? (
            <IconButton icon="close" label={`Cancel uploading ${it.file.name}`} size={18} onPress={() => void cancelUpload(it.id)} testID={`upload-${it.id}-cancel`} />
          ) : it.status === "failed" || it.status === "cancelled" ? (
            <IconButton icon="refresh" label={`Try uploading ${it.file.name} again`} size={18} onPress={() => void retryUpload(it.id)} testID={`upload-${it.id}-retry`} />
          ) : (
            <Icon name="done" size={18} color={colors.successText} />
          )}
        </View>
      ))}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  box: { marginHorizontal: gutter, marginBottom: space[2], padding: space[3], borderRadius: radius.md, backgroundColor: c.panel, gap: space[2] },
  head: { flexDirection: "row", alignItems: "center", gap: space[2] },
  line: { flex: 1 },
  bar: { marginBottom: space[1] },
  row: { flexDirection: "row", alignItems: "center", gap: space[2] },
  text: { flex: 1, minWidth: 0 },
}));
