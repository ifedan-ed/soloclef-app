// Research (plan §2.2, the web's research-panel.tsx): search the web for new
// sources and add the picks to the notebook, or read one pasted page. The
// query (up to 500 characters), where to look (one source, several at once,
// or Read a web page: a sheet), Fast or Deep (a sheet), then the search's
// progress with Cancel (each source's own in a search of several), an error
// with Retry, or the results to tick and add (up to 50). Where to look is
// remembered on the phone. Thumbnails come through the server's own image
// proxy. A tapped title opens in the browser sheet. The keyboard comes up
// only when the box is tapped; the page makes room for it and a drag puts it
// away (ui/KeyboardRoom.tsx's KeyboardScroll).
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useState } from "react";
import { Pressable, View } from "react-native";

import { Button } from "../../../ui/Button";
import { Header } from "../../../ui/Header";
import { Icon } from "../../../ui/Icon";
import { IconButton } from "../../../ui/IconButton";
import { KeyboardScroll } from "../../../ui/KeyboardRoom";
import { useReadingWidth } from "../../../ui/layout";
import { ProgressBar } from "../../../ui/ProgressBar";
import { Screen } from "../../../ui/Screen";
import { sheets } from "../../../ui/sheets/sheetQueue";
import { Text } from "../../../ui/Text";
import { InputBox } from "../../../ui/InputBox";
import { makeStyles, useTheme } from "../../../ui/theme/ThemeProvider";
import { gutter, radius, space } from "../../../ui/theme/tokens";
import { useToast } from "../../../ui/Toast";
import { useDelayedFlag } from "../../../ui/useDelayedFlag";
import { openSheet } from "../../sheets/catalog";
import type { ResearchImportItem, ResearchSearchRequest } from "../api";
import { useSourceScope } from "../sourceQueries";
import { ResearchResults } from "./ResearchResults";
import { MAX_RESEARCH_SOURCES, type ResearchMode, researchRequestFor, searchedSources, withoutUnavailable } from "./researchPicks";
import { failureReason, phaseLabel, type ProviderProgress } from "./researchState";
import { isPageUrl, isResearchSourceId, READ_PAGE_ID, sourceIcon, sourceName } from "./researchSources";
import { useReadWebPage, useRememberedPicks, useResearchImport, useResearchSearch, useResearchStatus } from "./useResearch";

/** A search query is at most 500 characters (`500`), the server's own limit. docs/limits.md, "Mirrored from the server". */
export const QUERY_MAX_CHARS = 500;

export const MODE_LABELS: Record<ResearchMode, string> = { fast: "Fast research", deep: "Deep research" };

type PageState = { status: "idle" } | { status: "adding" } | { status: "added" } | { status: "failed"; message: string | null };

export function ResearchScreen({ notebookId }: { notebookId: number }) {
  const st = useStyles();
  const { colors } = useTheme();
  const reading = useReadingWidth();
  const toast = useToast();
  const scope = useSourceScope(notebookId);
  const { state, search, clear } = useResearchSearch(scope);
  const importer = useResearchImport(scope);
  const pageAdder = useReadWebPage(scope);
  const { unavailable, pageReader } = useResearchStatus(scope);
  const [rememberedPicks, rememberPicks] = useRememberedPicks();
  const picks = withoutUnavailable(rememberedPicks, unavailable);
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<ResearchMode>("fast");
  const [pageState, setPageState] = useState<PageState>({ status: "idle" });
  const showProgress = useDelayedFlag(state.status === "searching");
  const readingPage = picks.source === READ_PAGE_ID;
  const canSubmit = pageState.status !== "adding" && (readingPage ? isPageUrl(query) : query.trim().length > 0);
  const searched = searchedSources(picks);

  const start = () => {
    if (!canSubmit) return;
    setPageState({ status: "idle" });
    if (readingPage) {
      clear();
      setPageState({ status: "adding" });
      pageAdder.mutate(query, {
        onSuccess: () => {
          setPageState({ status: "added" });
          setQuery("");
        },
        onError: (error) => setPageState({ status: "failed", message: error.message || null }),
      });
      return;
    }
    const request = researchRequestFor(query.trim(), picks, mode);
    if (request) {
      importer.reset();
      void search(request);
    }
  };
  const retry = (request: ResearchSearchRequest) => {
    importer.reset();
    void search(request);
  };
  const dismiss = () => {
    importer.reset();
    clear();
  };
  const importItems = (items: ResearchImportItem[]) =>
    importer.mutate(items, {
      onSuccess: () => {
        toast(items.length === 1 ? "Adding 1 source. It's being read now." : `Adding ${items.length} sources. They're being read now.`);
        dismiss();
        if (router.canGoBack()) router.back();
      },
    });
  const openLink = (url: string) => sheets.whenClear(() => void WebBrowser.openBrowserAsync(url).catch(() => {}));

  const chipLabel = searched.length > 1 ? `${searched.length} sources` : sourceName(picks.source);

  return (
    <Screen edges={["top", "bottom", "left", "right"]} testID="screen-notebook-research">
      <Header title="Research" subtitle="Search the web for new sources" />
      <KeyboardScroll contentContainerStyle={[st.body, reading]}>
        <View style={st.form} testID="research-form">
          <InputBox
            label={readingPage ? "Paste a link to a web page" : "Search the web for new sources"}
            icon={readingPage ? "link" : "search"}
            placeholder={readingPage ? "Paste a link to a web page" : "Search the web for new sources"}
            value={query}
            onChangeText={setQuery}
            onClear={() => setQuery("")}
            autoCapitalize="none"
            autoCorrect={!readingPage}
            keyboardType={readingPage ? "url" : "default"}
            inputMode={readingPage ? "url" : "search"}
            returnKeyType={readingPage ? "go" : "search"}
            onSubmitEditing={start}
            maxLength={readingPage ? 2048 : QUERY_MAX_CHARS}
            testID="research-query"
          />
          <View style={st.chips}>
            <Chip icon={searched.length > 1 ? "layers" : sourceIcon(picks.source)} label={chipLabel} a11y={`Search in: ${searched.length > 1 ? searched.map(sourceName).join(", ") : sourceName(picks.source)}`} onPress={() => openSheet("research-sources", { scope, picks, onChange: rememberPicks })} testID="research-source-chip" />
            {readingPage ? null : <Chip icon={mode} label={MODE_LABELS[mode]} a11y={`Research mode: ${MODE_LABELS[mode]}`} onPress={() => openSheet("research-mode", { mode, onChange: setMode })} testID="research-mode-chip" />}
            <View style={st.grow} />
            <IconButton icon="go" label={readingPage ? "Add page" : "Search"} onPress={start} disabled={!canSubmit} color={canSubmit ? colors.primaryFg : colors.mutedFg} style={[st.go, { backgroundColor: canSubmit ? colors.primary : colors.muted }]} testID="research-go" />
          </View>
        </View>

        {pageState.status === "adding" ? (
          <Text variant="small" tone="muted" accessibilityLiveRegion="polite" testID="research-page-adding">
            Adding the page…
          </Text>
        ) : pageState.status === "added" ? (
          <View style={st.card} accessibilityLiveRegion="polite" testID="research-page-added">
            <Icon name="done" size={16} color={colors.successText} />
            <View style={st.cardText}>
              <Text variant="small">Page added. It’s being read and will be ready in your sources shortly.</Text>
              <Text variant="caption" tone="muted">
                {pageReader === "browserbase" ? "Browserbase opens it in a real browser, so pages built with JavaScript work too." : "It's read the same way as search results you add."}
              </Text>
            </View>
            <Button small kind="ghost" label="Dismiss" onPress={() => setPageState({ status: "idle" })} testID="research-page-dismiss" />
          </View>
        ) : pageState.status === "failed" ? (
          <View style={[st.card, st.danger]} accessibilityRole="alert" testID="research-page-failed">
            <Icon name="warning" size={16} color={colors.dangerText} />
            <View style={st.cardText}>
              <Text variant="small" tone="danger">
                Couldn’t add that page.
              </Text>
              {pageState.message ? (
                <Text variant="caption" tone="muted">
                  {pageState.message}
                </Text>
              ) : null}
            </View>
            <Button small kind="ghost" label="Dismiss" onPress={() => setPageState({ status: "idle" })} testID="research-page-failed-dismiss" />
          </View>
        ) : null}

        {state.status === "searching" && showProgress ? (
          <View style={st.progress} accessibilityLiveRegion="polite" testID="research-progress">
            <View style={st.progressHead}>
              <Text variant="label" style={st.grow} numberOfLines={1} testID="research-phase">
                {phaseLabel(state.phase)}
              </Text>
              <Button small kind="ghost" label="Cancel" feelAs="stop" onPress={dismiss} testID="research-cancel" />
            </View>
            <ProgressBar value={state.progress} label={phaseLabel(state.phase)} />
            <ProviderList providers={state.providers} />
          </View>
        ) : null}

        {state.status === "error" ? (
          <View style={[st.card, st.danger, st.column]} accessibilityRole="alert" testID="research-error">
            <View style={st.row}>
              <Icon name="warning" size={16} color={colors.dangerText} />
              <View style={st.cardText}>
                <Text variant="small" tone="danger">
                  The search didn’t finish.
                </Text>
                {(() => {
                  const source = isResearchSourceId(state.source) ? state.source : state.request.source;
                  const reason = failureReason(source, state.code, state.message, sourceName);
                  return reason ? (
                    <Text variant="caption" tone="muted" testID="research-error-reason">
                      {reason}
                    </Text>
                  ) : null;
                })()}
              </View>
            </View>
            <View style={st.actions}>
              <Button small kind="ghost" label="Dismiss" onPress={dismiss} testID="research-error-dismiss" />
              <Button small kind="outline" label="Retry" onPress={() => retry(state.request)} testID="research-retry" />
            </View>
          </View>
        ) : null}

        {state.status === "results" ? (
          <ResearchResults
            results={state.results}
            source={state.request.source}
            providers={state.providers}
            several={(state.request.sources?.length ?? 0) > 1}
            importing={importer.isPending}
            importFailed={importer.isError}
            onImport={importItems}
            onDismiss={dismiss}
            onOpen={openLink}
          />
        ) : null}

        {state.status === "idle" && pageState.status === "idle" ? (
          <Text variant="caption" tone="muted" style={st.hint}>
            {readingPage ? "One http or https address, read in the background and added as a source." : `Up to ${MAX_RESEARCH_SOURCES} sources at once; up to 50 results added per search. Deep research reads more widely and takes longer.`}
          </Text>
        ) : null}
      </KeyboardScroll>
    </Screen>
  );
}

function Chip({ icon, label, a11y, onPress, testID }: { icon: Parameters<typeof Icon>[0]["name"]; label: string; a11y: string; onPress: () => void; testID: string }) {
  const st = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={a11y} testID={testID} style={({ pressed }) => [st.chip, pressed && { backgroundColor: colors.muted }]}>
      <Icon name={icon} size={14} color={colors.fg} />
      <Text variant="caption" numberOfLines={1} style={st.chipText}>
        {label}
      </Text>
      <Icon name="expand" size={12} color={colors.mutedFg} />
    </Pressable>
  );
}

/** How each source of a several-source search is getting on. */
export function ProviderList({ providers }: { providers: ProviderProgress[] }) {
  const st = useStyles();
  const { colors } = useTheme();
  if (!providers.length) return null;
  return (
    <View style={st.providers} testID="research-providers">
      {providers.map((p) => {
        const name = sourceName(p.source);
        const label = p.status === "done" ? `${name}: ${p.count ? `${p.count} found` : "nothing found"}` : p.status === "error" ? `${name}: didn't answer` : `${name}: searching`;
        return (
          <View key={p.source} style={[st.provider, p.status === "error" && { borderColor: colors.destructive }]} accessible accessibilityLabel={label} testID={`research-provider-${p.source}`}>
            <Icon name={sourceIcon(p.source)} size={12} color={p.status === "error" ? colors.dangerText : colors.mutedFg} />
            <Text variant="caption" tone={p.status === "error" ? "danger" : "default"} numberOfLines={1}>
              {name}
            </Text>
            {p.status === "done" ? (
              <Text variant="caption" tone="muted">
                ✓ {p.count ?? 0}
              </Text>
            ) : p.status === "error" ? (
              <Icon name="close" size={12} color={colors.dangerText} />
            ) : (
              <Text variant="caption" tone="muted">
                …
              </Text>
            )}
          </View>
        );
      })}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  body: { padding: gutter, gap: space[3] },
  form: { gap: space[2], padding: space[2], borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, backgroundColor: c.card },
  chips: { flexDirection: "row", alignItems: "center", gap: space[2], flexWrap: "wrap" },
  chip: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 32, paddingHorizontal: space[3], borderRadius: radius.pill, borderWidth: 1, borderColor: c.border, maxWidth: 200 },
  chipText: { flexShrink: 1 },
  grow: { flex: 1 },
  go: { width: 36, height: 36 },
  card: { flexDirection: "row", alignItems: "flex-start", gap: space[2], padding: space[3], borderRadius: radius.md, borderWidth: 1, borderColor: c.border },
  cardText: { flex: 1, minWidth: 0 },
  danger: { borderColor: c.destructive },
  column: { flexDirection: "column" },
  row: { flexDirection: "row", gap: space[2] },
  actions: { flexDirection: "row", justifyContent: "flex-end", gap: space[1] },
  progress: { gap: space[2], padding: space[3], borderRadius: radius.md, backgroundColor: c.panel },
  progressHead: { flexDirection: "row", alignItems: "center", gap: space[2] },
  providers: { flexDirection: "row", flexWrap: "wrap", gap: space[1] },
  provider: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: space[2], paddingVertical: 2, borderRadius: radius.pill, borderWidth: 1, borderColor: c.border, backgroundColor: c.card },
  hint: { paddingHorizontal: space[1] },
}));
