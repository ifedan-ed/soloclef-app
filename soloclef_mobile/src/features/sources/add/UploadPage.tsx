// The Upload page of Add sources (the web's DocumentUploadTab): the files
// picked (or a folder with its structure), what the chosen parser cannot
// read, Enable Vision LLM, Local or Cloud, and Upload. Nothing uploads
// before this page: the choices are made first, as on the web. Upload hands
// the files to the queue (lib/uploads/uploadQueue.ts) and closes the sheet;
// the Sources pane shows their progress. Over 100 MB on mobile data asks
// first (plan §5), on a page of this sheet.
import { useMemo, useState } from "react";
import { ScrollView, View } from "react-native";

import { extensionLabel, formatBytes } from "../../../lib/files/bytes";
import { folderOutline } from "../../../lib/files/folderWalk";
import { MOBILE_DATA_WARN_BYTES, type PickedFile, splitByExtension, totalSize } from "../../../lib/files/picked";
import { onMobileData } from "../../../lib/net/mobileData";
import { enqueueFiles, enqueueFolder } from "../../../lib/uploads/uploadQueue";
import { Button } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { IconButton } from "../../../ui/IconButton";
import { Text } from "../../../ui/Text";
import { makeStyles, useTheme } from "../../../ui/theme/ThemeProvider";
import { gutter, radius, space } from "../../../ui/theme/tokens";
import { acceptedExtensions, type DocumentParser, parserName, resolveParserChoice } from "../parserChoice";
import { useEtlCapabilities, type Scope } from "../sourceQueries";
import { ParserOptions } from "./ParserOptions";

export type Picked = { files: PickedFile[]; folder?: { name: string; skipped: number } };

type Rejected = { parser: DocumentParser | undefined; names: string[] };

export function UploadPage({ scope, picked, onAddMore, onDone, onAskMobileData }: {
  scope: Scope;
  picked: Picked;
  /** Closes the sheet and opens the picker again; the sheet comes back with both picks. */
  onAddMore: () => void;
  /** Closes the sheet once the files are queued. */
  onDone: (count: number) => void;
  /** Over 100 MB on mobile data: asks on a page of the sheet, then runs `go` if agreed. */
  onAskMobileData: (bytes: number, go: () => void) => void;
}) {
  const st = useStyles();
  const { colors } = useTheme();
  const capabilities = useEtlCapabilities(scope.accountId);
  const [files, setFiles] = useState(picked.files);
  const [selectedParser, setSelectedParser] = useState<DocumentParser | undefined>(undefined);
  const [vision, setVision] = useState(false);
  // The notice about files the parser can't read is dismissed per choice: a new parser or Vision setting shows it again.
  const [dismissedFor, setDismissedFor] = useState<string | null>(null);
  const [queuing, setQueuing] = useState(false);
  const choice = resolveParserChoice(capabilities.data, selectedParser);
  const parser = choice.effectiveParser;
  const accepted = useMemo(() => (capabilities.data ? acceptedExtensions(capabilities.data, parser, { visionRequested: vision }) : null), [capabilities.data, parser, vision]);
  // Once the parser's types are known (and each time the choice changes), what it cannot read is put aside and named, as on the web.
  const split = useMemo(() => (accepted ? splitByExtension(files, accepted) : { accepted: files, rejected: [] as PickedFile[] }), [files, accepted]);
  const choiceKey = `${parser ?? "default"}:${vision ? "vision" : "plain"}`;
  const rejected: Rejected | null = split.rejected.length && dismissedFor !== choiceKey ? { parser, names: split.rejected.map((f) => f.relativePath ?? f.name) } : null;
  const usable = split.accepted;

  const folder = picked.folder;
  const total = totalSize(usable);
  const outline = useMemo(() => (folder ? folderOutline(usable) : []), [folder, usable]);
  const count = usable.length;

  const upload = () => {
    if (!count || queuing) return;
    const go = () => {
      setQueuing(true);
      const options = { parser, useVision: vision };
      const queued = folder ? enqueueFolder({ name: folder.name, files: usable }, scope, options) : enqueueFiles(usable, scope, options);
      queued.then(() => onDone(count)).finally(() => setQueuing(false));
    };
    if (total > MOBILE_DATA_WARN_BYTES) {
      onMobileData().then((mobile) => (mobile ? onAskMobileData(total, go) : go()));
    } else go();
  };

  return (
    <ScrollView contentContainerStyle={st.body} keyboardShouldPersistTaps="handled">
      <View style={st.summary}>
        <Icon name={folder ? "folderOpen" : "document"} size={18} color={colors.mutedFg} />
        <Text variant="label" style={st.summaryText} numberOfLines={1} testID="upload-summary">
          {folder ? `${folder.name} · ${count === 1 ? "1 file" : `${count} files`} · ${formatBytes(total)}` : `${count} selected ${count === 1 ? "file" : "files"} · ${formatBytes(total)}`}
        </Text>
        <Button small kind="ghost" label="Add more" onPress={onAddMore} disabled={queuing || !!folder} testID="upload-add-more" />
      </View>
      {folder?.skipped ? (
        <Text variant="caption" tone="muted">
          {folder.skipped === 1 ? "1 file" : `${folder.skipped} files`} left out: deeper than 8 levels or past the first 500.
        </Text>
      ) : null}
      {rejected ? (
        <View style={st.notice} testID="upload-rejected">
          <View style={st.noticeText}>
            <Text variant="label">{rejected.names.length === 1 ? "1 file was not added" : `${rejected.names.length} files were not added`}</Text>
            <Text variant="caption" tone="muted">
              The {parserName(rejected.parser, capabilities.data)} parser can’t read: {rejected.names.join(", ")}
            </Text>
          </View>
          <IconButton icon="close" label="Dismiss" size={16} onPress={() => setDismissedFor(choiceKey)} testID="upload-rejected-dismiss" />
        </View>
      ) : null}
      <View style={st.list}>
        {folder
          ? outline.map((item) => (
              <View key={item.key} style={[st.fileRow, { paddingLeft: item.depth * 16 + space[2] }]}>
                <Icon name={item.isFolder ? "folderOpen" : "file"} size={14} color={item.isFolder ? colors.brandText : colors.mutedFg} />
                <Text variant="small" numberOfLines={1} style={st.fileName}>
                  {item.name}
                </Text>
                {!item.isFolder && item.size != null ? (
                  <Text variant="caption" tone="muted">
                    {formatBytes(item.size)}
                  </Text>
                ) : null}
              </View>
            ))
          : usable.map((file) => (
              <View key={file.id} style={st.fileRow} testID={`upload-file-${file.id}`}>
                <View style={st.badge}>
                  <Text variant="caption" tone="muted">
                    {extensionLabel(file.name)}
                  </Text>
                </View>
                <Text variant="small" numberOfLines={1} style={st.fileName}>
                  {file.name}
                </Text>
                <Text variant="caption" tone="muted">
                  {formatBytes(file.size)}
                </Text>
                <IconButton icon="close" label={`Remove ${file.name}`} size={16} onPress={() => setFiles((cur) => cur.filter((f) => f.id !== file.id))} disabled={queuing} testID={`upload-file-${file.id}-remove`} />
              </View>
            ))}
        {!count ? (
          <Text tone="muted" style={st.none}>
            Nothing left to upload.
          </Text>
        ) : null}
      </View>
      <ParserOptions choice={choice} parser={parser} onParser={setSelectedParser} vision={vision} onVision={setVision} disabled={queuing} testID="upload" />
      <Button
        label={folder ? `Upload folder (${count === 1 ? "1 file" : `${count} files`})` : `Upload ${count} ${count === 1 ? "file" : "files"}`}
        onPress={upload}
        disabled={!count || !capabilities.data}
        busy={queuing}
        feelAs="send"
        testID="upload-go"
      />
      {!capabilities.data ? (
        <Text variant="caption" tone="muted" testID="upload-waiting-capabilities">
          {capabilities.error ? "Couldn't read this server's parser choice; try again in a moment." : "Checking which files this server reads…"}
        </Text>
      ) : (
        <Text variant="caption" tone="muted">
          Maximum file size: 500 MB per file. Files upload one at a time, in the background, and appear in Sources as they land.
        </Text>
      )}
    </ScrollView>
  );
}

const useStyles = makeStyles((c) => ({
  body: { padding: gutter, gap: space[3] },
  summary: { flexDirection: "row", alignItems: "center", gap: space[2] },
  summaryText: { flex: 1 },
  notice: { flexDirection: "row", alignItems: "flex-start", gap: space[2], padding: space[3], borderRadius: radius.md, borderWidth: 1, borderColor: c.warningText },
  noticeText: { flex: 1, minWidth: 0 },
  list: { borderRadius: radius.md, borderWidth: 1, borderColor: c.border, paddingVertical: space[1], maxHeight: 220 },
  fileRow: { flexDirection: "row", alignItems: "center", gap: space[2], paddingHorizontal: space[2], minHeight: 36 },
  fileName: { flex: 1, minWidth: 0 },
  badge: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: radius.sm - 4, backgroundColor: c.muted },
  none: { padding: space[3] },
}));
