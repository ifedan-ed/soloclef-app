// Nextcloud (the web's nextcloud-picker.tsx): browse the connected Nextcloud
// from its root, open folders, search names from two characters, tick files
// the chosen parser reads (and whole folders), choose Local or Cloud and
// Vision, then Add. A pick with folders is previewed first ("Import 12 files
// (34 MB)?", up to 200 readable files, 8 levels deep); the import links what
// it makes to the notebook. Imported once, never synced; Refresh from
// Nextcloud lives on the source's menu afterwards.
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import * as WebBrowser from "expo-web-browser";
import { useMemo, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";

import { accountKey } from "../../../lib/api/queryKeys";
import { websiteUrl } from "../../../lib/api/server";
import { formatBytes } from "../../../lib/files/bytes";
import { Button } from "../../../ui/Button";
import { Checkbox } from "../../../ui/Checkbox";
import { Icon } from "../../../ui/Icon";
import { sheets } from "../../../ui/sheets/sheetQueue";
import { Text } from "../../../ui/Text";
import { InputBox } from "../../../ui/InputBox";
import { makeStyles, useTheme } from "../../../ui/theme/ThemeProvider";
import { gutter, radius, space, TOUCH } from "../../../ui/theme/tokens";
import { useDelayedFlag } from "../../../ui/useDelayedFlag";
import { type NextcloudImportPreview, type RemoteEntry, sourcesApi } from "../api";
import { FILE_KIND_ICONS, fileKind } from "../documentTypes";
import { breadcrumbs, countPicked, importErrorKind, importErrorText, isPickable, parentPath, type Selection, toggleAll, toggleEntry, withoutUnreadable } from "../nextcloud/pickerSelection";
import { acceptedExtensions, type DocumentParser, PARSER_NAMES, resolveParserChoice } from "../parserChoice";
import { type Scope, useEtlCapabilities } from "../sourceQueries";
import { ParserOptions } from "./ParserOptions";
import { SEARCH_DEBOUNCE_MS, useDebounced } from "./LibraryPage";

/** A Nextcloud name search needs 2 characters (`2`), the server's own minimum. docs/limits.md, "Mirrored from the server". */
export const NEXTCLOUD_SEARCH_MIN_CHARS = 2;

/** One Nextcloud import takes at most 200 files (`200`), 8 levels deep: the server's MAX_IMPORT_FILES, read back from its preview. docs/limits.md, "Mirrored from the server". */
export const NEXTCLOUD_MAX_FILES = 200;

export function useNextcloudConnection(scope: Scope) {
  return useQuery({
    queryKey: accountKey(scope.accountId, "nextcloud-connection"),
    queryFn: () => sourcesApi.nextcloudConnection(),
    staleTime: 60_000,
    retry: false,
  });
}

function useListing(scope: Scope, connectorId: number | null, path: string, query: string) {
  const term = useDebounced(query.trim(), SEARCH_DEBOUNCE_MS);
  const searching = term.length >= NEXTCLOUD_SEARCH_MIN_CHARS;
  const folder = useQuery({
    queryKey: accountKey(scope.accountId, "nextcloud-files", connectorId ?? 0, "folder", path),
    queryFn: () => sourcesApi.nextcloudBrowse(connectorId!, path),
    enabled: connectorId !== null && !searching,
    placeholderData: keepPreviousData,
    staleTime: 60_000,
    retry: false,
  });
  const search = useQuery({
    queryKey: accountKey(scope.accountId, "nextcloud-files", connectorId ?? 0, "search", term),
    queryFn: () => sourcesApi.nextcloudSearch(connectorId!, term),
    enabled: connectorId !== null && searching,
    placeholderData: keepPreviousData,
    staleTime: 60_000,
    retry: false,
  });
  const active = searching ? search : folder;
  return { searching, entries: active.data?.entries ?? [], isFetching: active.isFetching, isLoading: active.isLoading, error: active.error };
}

export function NextcloudPage({ scope, onImported }: { scope: Scope; onImported: (added: number, skipped: number) => void }) {
  const st = useStyles();
  const { colors } = useTheme();
  const queryClient = useQueryClient();
  const connection = useNextcloudConnection(scope);
  const capabilities = useEtlCapabilities(scope.accountId);
  const connectorId = connection.data?.connector_id ?? null;
  const usable = connectorId !== null && !connection.data?.needs_reconnect;
  const [path, setPath] = useState("/");
  const [query, setQuery] = useState("");
  const [selection, setSelection] = useState<Selection>(new Map());
  const [chosenParser, setChosenParser] = useState<DocumentParser | undefined>();
  const [vision, setVision] = useState(false);
  const [preview, setPreview] = useState<NextcloudImportPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const listing = useListing(scope, usable ? connectorId : null, path, query);
  const slow = useDelayedFlag(listing.isFetching || connection.isPending);

  const choice = resolveParserChoice(capabilities.data, chosenParser);
  const parser = choice.effectiveParser;
  const accepted = useMemo(() => (capabilities.data ? acceptedExtensions(capabilities.data, parser, { visionRequested: vision }) : null), [capabilities.data, parser, vision]);
  const acceptedFor = (p: DocumentParser | undefined, v: boolean) => (capabilities.data ? acceptedExtensions(capabilities.data, p, { visionRequested: v }) : null);
  const picked = countPicked(selection);
  const total = picked.files + picked.folders;
  const pickable = listing.entries.filter((entry) => isPickable(entry, accepted));
  const allPicked = pickable.length > 0 && pickable.every((entry) => selection.has(entry.path));
  const crumbs = breadcrumbs(path);

  const changeParser = (next: DocumentParser) => {
    setChosenParser(next);
    const nextAccepted = acceptedFor(next, vision);
    if (nextAccepted) setSelection((cur) => withoutUnreadable(cur, nextAccepted));
    setPreview(null);
  };
  const changeVision = (next: boolean) => {
    setVision(next);
    const nextAccepted = acceptedFor(parser, next);
    if (nextAccepted) setSelection((cur) => withoutUnreadable(cur, nextAccepted));
    setPreview(null);
  };
  const openFolder = (next: string) => {
    setQuery("");
    setPath(next);
  };

  const runImport = async () => {
    if (connectorId === null) return;
    setBusy(true);
    setProblem(null);
    try {
      const result = await sourcesApi.nextcloudImport(connectorId, { items: [...selection.values()], parser, use_vision_llm: vision, notebook_id: scope.notebookId });
      setSelection(new Map());
      setPreview(null);
      void queryClient.invalidateQueries({ queryKey: accountKey(scope.accountId, "nextcloud-refreshable") });
      onImported(result.document_ids.length, result.unsupported.length + result.too_large.length);
    } catch (error) {
      setProblem(importErrorText(importErrorKind(error), "import"));
    } finally {
      setBusy(false);
    }
  };
  const add = async () => {
    if (connectorId === null) return;
    if (picked.folders === 0) return runImport();
    setBusy(true);
    setProblem(null);
    try {
      setPreview(await sourcesApi.nextcloudPreview(connectorId, { items: [...selection.values()], parser, use_vision_llm: vision }));
    } catch (error) {
      setProblem(importErrorText(importErrorKind(error), "import"));
    } finally {
      setBusy(false);
    }
  };

  const connectorsPage = websiteUrl("/dashboard/settings/connectors");
  if (connection.isPending) return slow ? <Text tone="muted" style={st.pad}>Checking your Nextcloud connection…</Text> : null;
  if (connection.error) return <Text tone="danger" style={st.pad}>Couldn’t check your Nextcloud connection. {connection.error.message}</Text>;
  if (!connection.data?.configured || connectorId === null || !usable) {
    return (
      <View style={st.pad}>
        <Text tone="muted" testID="nextcloud-unavailable">
          {!connection.data?.configured ? "Nextcloud isn't set up on this server." : connectorId === null ? "Your Nextcloud isn't connected yet." : "Nextcloud needs reconnecting."}
        </Text>
        <Button kind="secondary" icon="openOutside" label="Connectors on the website" onPress={() => sheets.whenClear(() => void WebBrowser.openBrowserAsync(connectorsPage).catch(() => {}))} testID="nextcloud-connect-web" />
      </View>
    );
  }
  const listError = listing.error ? importErrorText(importErrorKind(listing.error), "browse") : null;
  return (
    <View style={st.fill}>
      <View style={st.top}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.crumbs} accessibilityLabel="Folder path">
          {crumbs.map((crumb, i) => {
            const last = i === crumbs.length - 1;
            const label = crumb.path === "/" ? "Nextcloud" : crumb.name;
            return (
              <View key={crumb.path} style={st.crumb}>
                {i > 0 ? <Icon name="forward" size={14} color={colors.mutedFg} /> : null}
                {last ? (
                  <Text variant="label" numberOfLines={1} aria-current="page" testID={`nextcloud-crumb-${i}`}>
                    {label}
                  </Text>
                ) : (
                  <Pressable onPress={() => openFolder(crumb.path)} accessibilityRole="button" accessibilityLabel={`Open folder ${label}`} hitSlop={6} testID={`nextcloud-crumb-${i}`}>
                    <Text variant="label" tone="muted" numberOfLines={1}>
                      {label}
                    </Text>
                  </Pressable>
                )}
              </View>
            );
          })}
        </ScrollView>
        <InputBox label="Search Nextcloud" icon="search" placeholder="Search Nextcloud" value={query} onChangeText={setQuery} onClear={() => setQuery("")} autoCapitalize="none" autoCorrect={false} returnKeyType="search" testID="nextcloud-search" />
        <View style={st.selectAllRow}>
          <Checkbox checked={allPicked} disabled={pickable.length === 0} onChange={() => setSelection((cur) => toggleAll(cur, listing.entries, accepted))} label="Select all" detail={slow ? "Loading…" : listing.searching ? "Every file found" : "Everything in this folder"} testID="nextcloud-select-all" style={st.selectAll} />
        </View>
      </View>
      <ScrollView style={st.list} keyboardShouldPersistTaps="handled" accessibilityLabel="Nextcloud files">
        {listError ? (
          <Text tone="muted" style={st.pad} testID="nextcloud-error">
            {listError}
          </Text>
        ) : listing.entries.length === 0 && !listing.isLoading ? (
          <Text tone="muted" style={st.pad} testID="nextcloud-empty">
            {listing.searching ? "No files match." : "This folder is empty."}
          </Text>
        ) : (
          listing.entries.map((entry) => <EntryRow key={entry.path} entry={entry} checked={selection.has(entry.path)} pickable={isPickable(entry, accepted)} parserLabel={PARSER_NAMES[parser ?? "local"]} showLocation={listing.searching} onToggle={() => { setPreview(null); setSelection((cur) => toggleEntry(cur, entry)); }} onOpen={() => openFolder(entry.path)} />)
        )}
      </ScrollView>
      <View style={st.foot}>
        <ParserOptions choice={choice} parser={parser} onParser={changeParser} vision={vision} onVision={changeVision} disabled={busy} testID="nextcloud" />
        {problem ? (
          <Text tone="danger" testID="nextcloud-problem">
            {problem}
          </Text>
        ) : null}
        {preview ? (
          <View style={st.confirm} accessibilityLiveRegion="polite" testID="nextcloud-confirm">
            <Text>
              {preview.over_limit
                ? `This selection has more than ${preview.max_files} readable files. Pick a smaller folder.`
                : preview.file_count === 0
                  ? "Nothing in this selection can be read by the chosen parser."
                  : `Import ${preview.file_count === 1 ? "1 file" : `${preview.file_count} files`} (${formatBytes(preview.total_bytes)})? Folders keep their structure in your library.`}
            </Text>
            {preview.unsupported_count + preview.too_large_count > 0 ? (
              <Text variant="caption" tone="muted">
                {preview.unsupported_count + preview.too_large_count === 1 ? "1 file is" : `${preview.unsupported_count + preview.too_large_count} files are`} skipped (unsupported type or too large).
              </Text>
            ) : null}
            <View style={st.actions}>
              <Button kind="ghost" label="Cancel" onPress={() => setPreview(null)} disabled={busy} testID="nextcloud-confirm-cancel" />
              {!preview.over_limit && preview.file_count > 0 ? <Button label={preview.file_count === 1 ? "Import 1 file" : `Import ${preview.file_count} files`} onPress={() => void runImport()} busy={busy} testID="nextcloud-confirm-import" /> : null}
            </View>
          </View>
        ) : (
          <View style={st.actions}>
            <Text variant="caption" tone="muted" style={st.pickedLine} testID="nextcloud-picked">
              {total > 0 ? `${picked.files === 1 ? "1 file" : `${picked.files} files`} and ${picked.folders === 1 ? "1 folder" : `${picked.folders} folders`} selected` : "Imported once, never synced."}
            </Text>
            <Button label={total === 0 ? "Add sources" : total === 1 ? "Add 1 source" : `Add ${total} sources`} onPress={() => void add()} disabled={total === 0} busy={busy} testID="nextcloud-add" />
          </View>
        )}
      </View>
    </View>
  );
}

function EntryRow({ entry, checked, pickable, parserLabel, showLocation, onToggle, onOpen }: { entry: RemoteEntry; checked: boolean; pickable: boolean; parserLabel: string; showLocation: boolean; onToggle: () => void; onOpen: () => void }) {
  const st = useStyles();
  const { colors } = useTheme();
  const kind = fileKind(entry);
  const modified = entry.modified ? new Date(entry.modified).toLocaleDateString(undefined, { dateStyle: "medium" }) : null;
  const meta = [entry.is_folder ? null : formatBytes(entry.size), modified].filter(Boolean).join(" · ");
  const location = showLocation ? parentPath(entry.path) : null;
  const line = pickable ? [location, meta].filter(Boolean).join(" · ") : `Not supported by the ${parserLabel} parser`;
  return (
    <View style={[st.row, !pickable && st.off]} testID={`nextcloud-entry-${entry.path}`}>
      <Checkbox checked={checked} disabled={!pickable} onChange={onToggle} label={entry.is_folder ? `Select folder ${entry.name}` : `Select ${entry.name}`} testID={`nextcloud-pick-${entry.path}`} />
      <Icon name={FILE_KIND_ICONS[kind]} size={18} color={entry.is_folder ? colors.brandText : colors.mutedFg} />
      {entry.is_folder ? (
        <Pressable style={st.rowText} onPress={onOpen} accessibilityRole="button" accessibilityLabel={`Open folder ${entry.name}`} testID={`nextcloud-open-${entry.path}`}>
          <Text variant="label" numberOfLines={1}>
            {entry.name}
          </Text>
          {location || meta ? (
            <Text variant="caption" tone="muted" numberOfLines={1}>
              {location ?? meta}
            </Text>
          ) : null}
        </Pressable>
      ) : (
        <View style={st.rowText}>
          <Text numberOfLines={1}>{entry.name}</Text>
          <Text variant="caption" tone="muted" numberOfLines={1}>
            {line}
          </Text>
        </View>
      )}
      {entry.is_folder ? <Icon name="forward" size={16} color={colors.mutedFg} /> : null}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1, minHeight: 0 },
  pad: { padding: gutter, gap: space[3] },
  top: { paddingHorizontal: gutter, paddingTop: space[2], gap: space[2] },
  crumbs: { flexDirection: "row", alignItems: "center", gap: space[1], minHeight: 28 },
  crumb: { flexDirection: "row", alignItems: "center", gap: space[1], maxWidth: 160 },
  selectAllRow: { marginHorizontal: -gutter },
  selectAll: { paddingLeft: gutter },
  list: { flexGrow: 1, flexShrink: 1, borderTopWidth: 1, borderTopColor: c.border, minHeight: 120 },
  row: { flexDirection: "row", alignItems: "center", gap: space[2], minHeight: TOUCH + 4, paddingLeft: space[1], paddingRight: space[3], borderBottomWidth: 1, borderBottomColor: c.border },
  rowText: { flex: 1, minWidth: 0 },
  off: { opacity: 0.55 },
  foot: { padding: gutter, paddingTop: space[2], gap: space[2], borderTopWidth: 1, borderTopColor: c.border },
  confirm: { gap: space[2], padding: space[3], borderRadius: radius.md, backgroundColor: c.panel },
  actions: { flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: space[2] },
  pickedLine: { flex: 1 },
}));
