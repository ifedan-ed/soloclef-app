// A report's reading view (plan §2.5), the web's report-viewer.tsx
// natively: the sections of a Markdown report drawn as answers are, with a
// numbered contents sheet that follows the reading position; the
// "Recommended" Studio outputs the backend proposes under the sections they
// deepen (Add starts one, Dismiss hides it; an added one shows its progress
// in place and opens its own viewer once ready); long-press a paragraph to
// Explain it in the chat (the phone's answer to selecting text); Open PDF or
// Word, and Share. An interactive report keeps its own page in the sandboxed
// WebView and gets its contents through the bridge; a report with no
// readable text shows its file. `shared` is a public link's copy
// (features/public/PublicOutputScreen.tsx): the same reading view and contents,
// read through the link, with no recommendations and no Explain (the visitor
// has no notebook chat to ask; `onExplain` is null).
import { useMemo, useRef, useState } from "react";
import { type NativeScrollEvent, type NativeSyntheticEvent, Pressable, ScrollView, View } from "react-native";

import type { StudioOutput } from "../../../lib/api/models";
import { isInFlight, isStudioKind, knownPhase } from "../../../lib/studio/catalog";
import { reportPassageMessage } from "../../../lib/studio/explain";
import { KIND_LABELS, PHASE_LABELS, WORDS } from "../../../lib/studio/labels";
import { type ArtifactManifest, primaryFile } from "../../../lib/studio/manifest";
import { activeSectionIndex, isReadable, paragraphsOf, READING_LINE_PT, type ReportSection, splitReport } from "../../../lib/studio/report/outline";
import { placeSuggestions, type ReportSuggestion, suggestionPhase } from "../../../lib/studio/report/suggestions";
import { Button } from "../../../ui/Button";
import { feel } from "../../../ui/haptics";
import { Icon } from "../../../ui/Icon";
import { IconButton } from "../../../ui/IconButton";
import { Markdown } from "../../../ui/markdown/Markdown";
import { ReadingScroll } from "../../../ui/ReadingScroll";
import { Text } from "../../../ui/Text";
import { makeStyles, useTheme } from "../../../ui/theme/ThemeProvider";
import { gutter, radius, space } from "../../../ui/theme/tokens";
import { outputStatus } from "../../notebooks/working/fromOutputs";
import { openSheet } from "../../sheets/catalog";
import { type StudioScope, useReportView, useStudioOutputs } from "../queries";
import { KIND_ICONS, openOutput } from "../StudioPane";
import { OpenFileButtons } from "./DocumentViewer";
import { InteractiveReport, type ReportFrameHandle } from "./InteractiveReport";

/** A tap's scroll settles for this long before the reading position is measured again (the web's JUMP_LOCK_MS). docs/limits.md, "Studio". */
export const JUMP_LOCK_MS = 900;

/** A paragraph held this long asks the chat to explain it (the phone's text selection). docs/limits.md, "Studio". */
export const EXPLAIN_HOLD_MS = 350;

export function ReportViewer({ scope, notebookId, output, manifest, onExplain, shared = false }: { scope: StudioScope; notebookId: number; output: Pick<StudioOutput, "id" | "title" | "options">; manifest: ArtifactManifest; onExplain: ((message: string) => void) | null; shared?: boolean }) {
  const st = useStyles();
  const primary = primaryFile(manifest);
  const { view, add, dismiss } = useReportView(scope, output.id, !shared);
  const outputs = useStudioOutputs(notebookId, !shared);
  const outline = useMemo(() => splitReport(manifest.markdown_representation), [manifest.markdown_representation]);
  const interactive = !!primary && (view.data?.format === "interactive" || output.options.format === "interactive" || primary.mime_type.startsWith("text/html"));
  const mode: "interactive" | "document" | "file" = interactive ? "interactive" : isReadable(outline) ? "document" : "file";

  const [frameToc, setFrameToc] = useState<string[]>([]);
  const items = mode === "document" ? outline.sections.map((s) => ({ index: s.index, label: s.heading })) : frameToc.map((label, index) => ({ index, label }));
  const [active, setActive] = useState(0);
  const lockedUntil = useRef(0);
  const scroller = useRef<ScrollView>(null);
  const frame = useRef<ReportFrameHandle>(null);
  const sectionY = useRef<number[]>([]);
  const scrollY = useRef(0);
  const viewportH = useRef(0);
  const contentH = useRef(0);

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, layoutMeasurement, contentSize } = e.nativeEvent;
    scrollY.current = contentOffset.y;
    viewportH.current = layoutMeasurement.height;
    contentH.current = contentSize.height;
    if (Date.now() < lockedUntil.current) return;
    const tops = outline.sections.map((s) => (sectionY.current[s.index] ?? 0) - contentOffset.y);
    const atBottom = contentSize.height > layoutMeasurement.height && contentOffset.y + layoutMeasurement.height >= contentSize.height - 4;
    const index = activeSectionIndex(tops, { offset: READING_LINE_PT, atBottom });
    if (index >= 0) setActive(index);
  };
  const jump = (index: number) => {
    setActive(index);
    lockedUntil.current = Date.now() + JUMP_LOCK_MS;
    if (mode === "interactive") frame.current?.goto(index);
    else {
      const y = sectionY.current[index];
      if (typeof y === "number") scroller.current?.scrollTo({ y: Math.max(0, y - 16), animated: true });
    }
  };
  const showContents = () => openSheet("report-contents", { items, active, onJump: jump });

  const outputsById = new Map((outputs.data ?? []).map((o) => [o.id, o]));
  const placed = useMemo(() => placeSuggestions(outline.sections, view.data?.suggestions ?? []), [outline.sections, view.data?.suggestions]);
  const [failedToStart, setFailedToStart] = useState<Set<string>>(new Set());
  const addSuggestion = (s: ReportSuggestion) => {
    setFailedToStart((p) => {
      const next = new Set(p);
      next.delete(s.id);
      return next;
    });
    add.mutate(s.id, { onError: () => setFailedToStart((p) => new Set(p).add(s.id)) });
  };

  const bar = (
    <View style={st.bar}>
      {items.length ? <Button small kind="outline" icon="list" label={WORDS.contents} accessibilityHint={WORDS.toggle_contents} onPress={showContents} testID="report-contents" /> : null}
      {mode !== "interactive" ? <OpenFileButtons manifest={manifest} file={primary} testID="report" /> : null}
    </View>
  );

  if (mode === "interactive" && primary) {
    return (
      <View style={st.fill} testID="viewer-report-interactive">
        {bar}
        <InteractiveReport ref={frame} artifactId={manifest.artifact_id} generation={manifest.generation} file={primary} onToc={setFrameToc} onActive={(i) => Date.now() >= lockedUntil.current && setActive(i)} />
      </View>
    );
  }
  if (mode === "file") {
    return (
      <ScrollView contentContainerStyle={st.body} testID="viewer-report-file">
        <OpenFileButtons manifest={manifest} file={primary} testID="report" />
        {outline.preamble ? <Markdown text={outline.preamble} /> : null}
      </ScrollView>
    );
  }

  const explainPassage = onExplain
    ? (passage: string) => {
        feel("choice");
        onExplain(reportPassageMessage({ title: outline.title ?? output.title, passage }));
      }
    : null;

  return (
    <View style={st.fill} testID="viewer-report">
      {bar}
      <ReadingScroll ref={scroller} onScroll={onScroll} contentContainerStyle={st.body} testID="report-scroll">
        {/* The report's own title, unless the page's heading already says it. */}
        {outline.title && outline.title.trim().toLocaleLowerCase() !== output.title.trim().toLocaleLowerCase() ? (
          <Text variant="title" accessibilityRole="header" testID="report-title">
            {outline.title}
          </Text>
        ) : null}
        {outline.preamble ? <Paragraphs markdown={outline.preamble} onExplain={explainPassage} prefix="preamble" /> : null}
        {outline.sections.map((section) => (
          <View key={section.index} onLayout={(e) => { sectionY.current[section.index] = e.nativeEvent.layout.y; }} style={st.section} testID={`report-section-${section.index}`} accessibilityLabel={section.heading}>
            <Paragraphs markdown={section.markdown} onExplain={explainPassage} prefix={`s${section.index}`} />
            {(placed.get(section.index) ?? []).map((suggestion) => (
              <SuggestionCard key={suggestion.id} suggestion={suggestion} output={suggestion.output_id != null ? outputsById.get(suggestion.output_id) : undefined} adding={add.isPending && add.variables === suggestion.id} error={failedToStart.has(suggestion.id)} notebookId={notebookId} onAdd={() => addSuggestion(suggestion)} onDismiss={() => dismiss.mutate(suggestion.id)} />
            ))}
          </View>
        ))}
        {view.isError ? (
          <Text variant="caption" tone="muted" testID="report-suggestions-unavailable">
            {"Recommended outputs aren't available right now."}
          </Text>
        ) : null}
      </ReadingScroll>
    </View>
  );
}

/** A section's paragraphs; a long press on one asks the chat to explain it (none through a public link). */
function Paragraphs({ markdown, onExplain, prefix }: { markdown: string; onExplain: ((passage: string) => void) | null; prefix: string }) {
  const { colors } = useTheme();
  const [held, setHeld] = useState<number | null>(null);
  if (!onExplain) {
    return (
      <>
        {paragraphsOf(markdown).map((text, i) => (
          <View key={i} testID={`report-paragraph-${prefix}-${i}`}>
            <Markdown text={text} />
          </View>
        ))}
      </>
    );
  }
  return (
    <>
      {paragraphsOf(markdown).map((text, i) => (
        <Pressable
          key={i}
          onLongPress={() => {
            setHeld(i);
            onExplain(text);
            setTimeout(() => setHeld(null), 400);
          }}
          delayLongPress={EXPLAIN_HOLD_MS}
          accessibilityActions={[{ name: "longpress", label: WORDS.explain_selection_label }]}
          onAccessibilityAction={(e) => e.nativeEvent.actionName === "longpress" && onExplain(text)}
          accessibilityHint="Hold to explain this in the chat"
          style={held === i ? { backgroundColor: colors.panel, borderRadius: radius.sm } : undefined}
          testID={`report-paragraph-${prefix}-${i}`}
        >
          {/* The hold is this paragraph's Explain, so its words don't also take the system's selection. */}
          <Markdown text={text} selectable={false} />
        </Pressable>
      ))}
    </>
  );
}

/** A recommended output under a section: the offer, its progress, the finished output, or the failure. */
function SuggestionCard({ suggestion, output, adding, error, notebookId, onAdd, onDismiss }: { suggestion: ReportSuggestion; output: StudioOutput | undefined; adding: boolean; error: boolean; notebookId: number; onAdd: () => void; onDismiss: () => void }) {
  const st = useStyles();
  const { colors } = useTheme();
  const phase = suggestionPhase(suggestion, output, adding);
  const kindLabel = KIND_LABELS[suggestion.kind] ?? suggestion.kind;
  const icon = isStudioKind(suggestion.kind) ? KIND_ICONS[suggestion.kind] : "studio";
  if (phase === "starting" || phase === "running") {
    const step = output && output.status === "running" ? knownPhase(output.phase) : null;
    const detail = [step ? PHASE_LABELS[step] : null, output?.progress ? `${output.progress}%` : null].filter(Boolean).join(" · ");
    return (
      <View style={[st.card, { backgroundColor: colors.panel }]} accessibilityLiveRegion="polite" testID={`report-suggestion-${suggestion.id}`}>
        <Icon name="refresh" size={18} color={colors.mutedFg} />
        <View style={{ flex: 1 }}>
          <Text variant="label">{WORDS.generating(kindLabel)}</Text>
          <Text variant="caption" tone="muted">
            {suggestion.title}
            {detail ? ` · ${detail}` : ""}
          </Text>
        </View>
      </View>
    );
  }
  if (phase === "ready" && output) {
    return (
      <Pressable style={[st.card, { backgroundColor: colors.panel }]} accessibilityRole="button" accessibilityLabel={`${kindLabel}: ${output.title}. ${WORDS.open}`} onPress={() => openOutput(notebookId, output.id)} testID={`report-suggestion-${suggestion.id}`}>
        <Icon name={icon} size={18} color={colors.mutedFg} />
        <View style={{ flex: 1 }}>
          <Text variant="caption" tone="muted">
            {kindLabel}
          </Text>
          <Text variant="label">{output.title}</Text>
          {!isInFlight(output.status) && output.status !== "ready" ? (
            <Text variant="caption" tone="danger">
              {outputStatus(output)}
            </Text>
          ) : null}
        </View>
        <Icon name="forward" size={18} color={colors.mutedFg} />
      </Pressable>
    );
  }
  const failed = phase === "failed";
  return (
    <View style={[st.card, { backgroundColor: colors.panel, flexWrap: "wrap" }]} testID={`report-suggestion-${suggestion.id}`}>
      <Icon name={failed ? "warning" : icon} size={18} color={failed ? colors.dangerText : colors.mutedFg} />
      <View style={{ flex: 1, minWidth: 160 }}>
        <Text variant="caption" tone="muted">
          {failed ? WORDS.failed(kindLabel) : `${WORDS.recommended} · ${kindLabel}`}
        </Text>
        <Text variant="label">{suggestion.title}</Text>
        {suggestion.focus ? (
          <Text variant="small" tone="muted">
            {suggestion.focus}
          </Text>
        ) : null}
        {error ? (
          <Text variant="small" tone="danger" accessibilityLiveRegion="assertive">
            {WORDS.start_failed}
          </Text>
        ) : null}
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: space[1] }}>
        <Button small kind={failed ? "outline" : "primary"} icon={failed ? "retry" : "plus"} label={failed ? WORDS.try_again : WORDS.add} accessibilityHint={failed ? WORDS.try_again_label(suggestion.title) : WORDS.add_label(kindLabel, suggestion.title)} onPress={onAdd} testID={`report-suggestion-${suggestion.id}-add`} />
        <IconButton icon="close" label={WORDS.dismiss(suggestion.title)} onPress={onDismiss} testID={`report-suggestion-${suggestion.id}-dismiss`} />
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1 },
  bar: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space[2], paddingHorizontal: gutter, paddingVertical: space[2], borderBottomWidth: 1, borderBottomColor: c.border },
  body: { padding: gutter, gap: space[3], paddingBottom: space[10] },
  section: { gap: space[3] },
  card: { flexDirection: "row", alignItems: "center", gap: space[3], borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, padding: space[3], marginVertical: space[2] },
}));

export type { ReportSection };
