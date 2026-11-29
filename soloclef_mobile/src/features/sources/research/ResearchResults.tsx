// What a search found (the web's research-results.tsx and result-row.tsx):
// a row per result with its thumbnail (the server's image proxy; the
// source's mark until it loads), title, snippet, where it is from, a paper's
// badges and open access, and a checkbox; Select all; sources that did not
// answer; Add N sources (at most 50 at once).
import { Image } from "expo-image";
import { useState } from "react";
import { Pressable, View } from "react-native";

import { Button } from "../../../ui/Button";
import { Checkbox } from "../../../ui/Checkbox";
import { Icon } from "../../../ui/Icon";
import { IconButton } from "../../../ui/IconButton";
import { Text } from "../../../ui/Text";
import { makeStyles, useTheme } from "../../../ui/theme/ThemeProvider";
import { radius, space } from "../../../ui/theme/tokens";
import { useDelayedFlag } from "../../../ui/useDelayedFlag";
import { type Paper, type ResearchImportItem, type ResearchResult, sourcesApi } from "../api";
import { selectAllChecked } from "../sourceSelection";
import { canImport, importItemsFor, initialSelection, MAX_RESEARCH_IMPORT, resultsSelectState, selectAllResults, toggleResult } from "./researchSelection";
import { failureReason, type ProviderProgress } from "./researchState";
import { sourceIcon, sourceName } from "./researchSources";

const BADGES: Record<string, string> = { pubmed: "PubMed", pmc: "PMC", arxiv: "arXiv", medrxiv: "medRxiv", biorxiv: "bioRxiv", scholar: "Scholar" };

export function ResearchResults({ results, source, providers = [], several = false, importing, importFailed, onImport, onDismiss, onOpen }: {
  results: ResearchResult[];
  /** The request's source, as sent (not read here; the rows carry their own). */
  source: string;
  providers?: ProviderProgress[];
  several?: boolean;
  importing: boolean;
  importFailed: boolean;
  onImport: (items: ResearchImportItem[]) => void;
  onDismiss: () => void;
  onOpen: (url: string) => void;
}) {
  const st = useStyles();
  const { colors } = useTheme();
  const [selected, setSelected] = useState(() => initialSelection(results));
  const showSpinner = useDelayedFlag(importing);
  const state = resultsSelectState(results, selected);
  const items = importItemsFor(results, selected);
  const overLimit = items.length > MAX_RESEARCH_IMPORT;
  const failed = providers.filter((p) => p.status === "error");
  const found = results.length === 0 ? "No sources found" : results.length === 1 ? "1 source found" : `${results.length} sources found`;
  return (
    <View style={st.box} accessibilityLabel="Web search results" testID="research-results">
      <View style={st.head}>
        <Text variant="label" style={st.grow} numberOfLines={1} testID="research-found">
          {found}
        </Text>
        <IconButton icon="close" label="Dismiss" size={18} onPress={onDismiss} testID="research-results-dismiss" />
      </View>
      {failed.length ? (
        <View style={st.failed} testID="research-failed-sources">
          <View style={st.failedHead}>
            <Icon name="warning" size={12} color={colors.dangerText} />
            <Text variant="caption">Not every source answered:</Text>
          </View>
          {failed.map((p) => (
            <Text key={p.source} variant="caption" tone="muted" style={st.failedLine}>
              {failureReason(p.source, p.code, p.message, sourceName) ?? `${sourceName(p.source)}: didn't answer`}
            </Text>
          ))}
        </View>
      ) : null}
      {results.length === 0 ? (
        <Text variant="small" tone="muted" style={st.pad} testID="research-none">
          Nothing matched. Try a different query or source.
        </Text>
      ) : (
        <>
          <View style={st.selectAll}>
            <Checkbox checked={selectAllChecked(state)} onChange={() => setSelected(selectAllResults(results, state))} label="Select all" detail={`${items.length} of ${results.length} ticked`} testID="research-select-all" style={st.selectAllBox} />
          </View>
          {results.map((result) => (
            <ResultRow key={result.id} result={result} checked={selected.has(result.id)} showSource={several} onToggle={() => setSelected((cur) => toggleResult(cur, result.id))} onOpen={() => onOpen(result.url)} />
          ))}
          <View style={st.foot}>
            {overLimit ? (
              <Text variant="caption" tone="muted" testID="research-over-limit">
                You can add up to {MAX_RESEARCH_IMPORT} sources at a time.
              </Text>
            ) : null}
            {importFailed ? (
              <Text variant="caption" tone="danger" accessibilityRole="alert" testID="research-import-failed">
                Couldn’t add the selected sources.
              </Text>
            ) : null}
            <Button
              label={importFailed ? (items.length === 1 ? "Try adding 1 source again" : `Try adding ${items.length} sources again`) : items.length === 0 ? "Add sources" : items.length === 1 ? "Add 1 source" : `Add ${items.length} sources`}
              onPress={() => onImport(items)}
              disabled={!canImport(items)}
              busy={importing && showSpinner}
              feelAs="approve"
              style={st.add}
              testID="research-import"
            />
          </View>
        </>
      )}
    </View>
  );
}

function ResultRow({ result, checked, showSource, onToggle, onOpen }: { result: ResearchResult; checked: boolean; showSource: boolean; onToggle: () => void; onOpen: () => void }) {
  const st = useStyles();
  return (
    <View style={st.row} testID={`research-result-${result.id}`}>
      <Thumbnail result={result} />
      <View style={st.rowText}>
        <Pressable onPress={onOpen} accessibilityRole="link" accessibilityLabel={`${result.title || result.url}. Opens in the browser`} testID={`research-result-${result.id}-open`}>
          <Text variant="label" numberOfLines={2}>
            {result.title || result.url}
          </Text>
        </Pressable>
        {result.snippet ? (
          <Text variant="caption" tone="muted" numberOfLines={2}>
            {result.snippet}
          </Text>
        ) : null}
        {result.meta ? (
          <Text variant="caption" tone="muted" numberOfLines={1}>
            {result.meta}
          </Text>
        ) : null}
        {result.paper ? <PaperBadges paper={result.paper} /> : null}
        {showSource ? (
          <View style={st.from} testID={`research-result-${result.id}-from`}>
            <Icon name={sourceIcon(result.source)} size={10} />
            <Text variant="caption" tone="muted" numberOfLines={1}>
              From {sourceName(result.source)}
            </Text>
          </View>
        ) : null}
      </View>
      <Checkbox checked={checked} onChange={onToggle} label={`Select ${result.title || result.url}`} testID={`research-result-${result.id}-pick`} />
    </View>
  );
}

/** A fixed tile: the source's mark from the first paint, the image (or favicon) over it once loaded; one that fails leaves the mark. */
function Thumbnail({ result }: { result: ResearchResult }) {
  const st = useStyles();
  const { colors } = useTheme();
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const image = result.thumbnail_url ?? result.favicon_url ?? null;
  const isFavicon = !result.thumbnail_url && !!result.favicon_url;
  const showImage = !!image && !failed;
  return (
    <View style={st.thumb} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {!(showImage && loaded) ? <Icon name={sourceIcon(result.source)} size={20} color={colors.mutedFg} /> : null}
      {showImage && image ? (
        <Image
          source={{ uri: sourcesApi.absolute(image) }}
          style={[isFavicon ? st.favicon : st.thumbImage, { opacity: loaded ? 1 : 0 }]}
          contentFit={isFavicon ? "contain" : "cover"}
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
          cachePolicy="disk"
          transition={150}
          testID={`research-result-${result.id}-thumb`}
        />
      ) : null}
    </View>
  );
}

function PaperBadges({ paper }: { paper: Paper }) {
  const st = useStyles();
  const { colors } = useTheme();
  const badges = (paper.badges ?? []).filter((b) => BADGES[b]);
  if (!badges.length && !paper.open_access) return null;
  return (
    <View style={st.badges}>
      {badges.map((b) => (
        <View key={b} style={st.badge}>
          <Text variant="caption" tone="muted">
            {BADGES[b]}
          </Text>
        </View>
      ))}
      {paper.open_access ? (
        <View style={[st.badge, st.openAccess]} accessibilityLabel="Open access: a free full text exists; adding the paper imports it when it can.">
          <Icon name="openAccess" size={10} color={colors.successText} />
          <Text variant="caption" tone="success">
            Open access
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  box: { borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, backgroundColor: c.card },
  head: { flexDirection: "row", alignItems: "center", paddingLeft: space[3], paddingRight: space[1], minHeight: 44 },
  grow: { flex: 1 },
  failed: { paddingHorizontal: space[3], paddingVertical: space[2], borderTopWidth: 1, borderTopColor: c.border, gap: 2 },
  failedHead: { flexDirection: "row", alignItems: "center", gap: space[1] },
  failedLine: { paddingLeft: space[4] },
  pad: { padding: space[3] },
  selectAll: { borderTopWidth: 1, borderTopColor: c.border },
  selectAllBox: { paddingLeft: space[3] },
  row: { flexDirection: "row", alignItems: "flex-start", gap: space[2], paddingLeft: space[3], paddingRight: space[1], paddingVertical: space[2], borderTopWidth: 1, borderTopColor: c.border },
  rowText: { flex: 1, minWidth: 0, gap: 2 },
  thumb: { width: 48, height: 48, borderRadius: radius.sm, backgroundColor: c.muted, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  thumbImage: { position: "absolute", width: 48, height: 48 },
  favicon: { position: "absolute", width: 20, height: 20 },
  from: { flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "flex-start", paddingHorizontal: 6, paddingVertical: 1, borderRadius: radius.pill, backgroundColor: c.muted },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: 4, marginTop: 2 },
  badge: { flexDirection: "row", alignItems: "center", gap: 2, paddingHorizontal: 4, paddingVertical: 1, borderRadius: 4, borderWidth: 1, borderColor: c.border },
  openAccess: { borderColor: c.successText },
  foot: { padding: space[2], gap: space[1], borderTopWidth: 1, borderTopColor: c.border },
  add: { alignSelf: "stretch", borderRadius: radius.pill },
}));
