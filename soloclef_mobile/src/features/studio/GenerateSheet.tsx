// Generate (plan §2.5), the web's generate-dialog.tsx as one sheet: the nine
// kinds, then a kind's page with its options (described cards, pills with
// the default named beside the label, or a sideways row of pictures), the
// report templates, the language, the sources to use, the focus with three
// ideas at a time and More ideas, and Generate now. Each second step
// (sources, language, a template's instructions) is a page of this sheet. A
// notebook with no sources gets the ways to add some instead. Defaults are
// the web's, so "Generate now" with nothing touched asks for exactly what
// the website would (tests/web/studio.test.ts).
import { useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, TextInput, View } from "react-native";

import { calls } from "../../lib/api/instance";
import { websiteUrl } from "../../lib/api/server";
import type { NotebookSource } from "../../lib/api/models";
import type { Schemas } from "../../lib/api/typed";
import { CUSTOM_STYLE_MAX_CHARS, FOCUS_MAX_CHARS, STUDIO_TILES, studioTile, TEMPLATE_PROMPT_MAX_CHARS, type StudioKind, type StudioOptionGroup } from "../../lib/studio/catalog";
import { FIELDS, KINDS, OPTIONS, TEMPLATES, WORDS } from "../../lib/studio/labels";
import {
  advanceRotation,
  appendSuggestion,
  buildStudioRequest,
  claimOpenOffset,
  initialDialogState,
  languageName,
  loadRotationCounters,
  needsStyleDescription,
  newRequestId,
  type RotationState,
  startRotation,
  STUDIO_LANGUAGES,
  suggestionVariant,
  suggestionWindow,
  type StudioDialogState,
} from "../../lib/studio/request";
import { Button } from "../../ui/Button";
import { feel } from "../../ui/haptics";
import { Icon } from "../../ui/Icon";
import { IconButton } from "../../ui/IconButton";
import { ListRow } from "../../ui/ListRow";
import { Segmented } from "../../ui/Segmented";
import type { SheetContentProps } from "../../ui/sheets/SheetHost";
import { SheetHeader } from "../../ui/sheets/Sheet";
import { useSheetPages } from "../../ui/sheets/SheetPages";
import { Text } from "../../ui/Text";
import { makeStyles, useTheme } from "../../ui/theme/ThemeProvider";
import { MAX_FONT_SCALE, radius, space, TOUCH, type } from "../../ui/theme/tokens";
import { useToast } from "../../ui/Toast";
import { useDelayedFlag } from "../../ui/useDelayedFlag";
import { useNotebook, useSources } from "../notebooks/notebook/notebookQueries";
import { openSheet } from "../sheets/catalog";
import { reportTemplatesKey, suggestionsKey, usePodcastLanguages, useReportTemplates, useStudioMutations, useStudioScope, useSuggestions } from "./queries";
import { KIND_ICONS } from "./StudioPane";

type Page = "kinds" | "form" | "sources" | "language" | "template" | "needs-sources";

export function GenerateSheet({ props, close }: SheetContentProps<{ notebookId: number; kind?: StudioKind }>) {
  const { notebookId } = props;
  const { scope, focused } = useStudioScope(notebookId);
  const notebook = useNotebook({ accountId: scope?.accountId, notebookId, focused });
  const sources = useSources({ accountId: scope?.accountId, notebookId, focused });
  const { colors } = useTheme();
  const pages = useSheetPages<Page>(props.kind ? "form" : "kinds");
  const [kind, setKind] = useState<StudioKind | null>(props.kind ?? null);
  const [state, setState] = useState<StudioDialogState | null>(null);

  const pick = (next: StudioKind) => {
    feel("choice");
    setKind(next);
    setState(null);
    pages.push("form");
  };

  if (pages.page === "kinds" || !kind) {
    return (
      <View>
        <SheetHeader title="Generate" onClose={() => close()} testID="generate" />
        <View style={grid.grid}>
          {STUDIO_TILES.map((tile) => (
            <Pressable key={tile.kind} testID={`generate-kind-${tile.kind}`} accessibilityRole="button" accessibilityLabel={KINDS[tile.kind].label} accessibilityHint={KINDS[tile.kind].tooltip} onPress={() => pick(tile.kind)} style={({ pressed }) => [grid.tile, { borderColor: colors.border }, pressed && { backgroundColor: colors.muted }]}>
              <Icon name={KIND_ICONS[tile.kind]} size={18} />
              <Text variant="label" numberOfLines={2} style={{ flex: 1 }}>
                {KINDS[tile.kind].label}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>
    );
  }

  const list = sources.data ?? [];
  if (sources.data && list.length === 0) {
    return (
      <View>
        <SheetHeader title={KINDS[kind].dialog_title} onBack={pages.depth > 1 ? pages.back : undefined} onClose={() => close()} testID="generate-needs-sources" />
        <View style={form.body}>
          <Text variant="subheading" accessibilityRole="header">
            {WORDS.needs_sources_title}
          </Text>
          <Text tone="muted">{WORDS.needs_sources_body(KINDS[kind].label)}</Text>
          <ListRow icon="document" label={WORDS.add_sources} detail={WORDS.needs_sources_add_hint} onPress={() => close(() => openSheet("add-sources", { notebookId }))} testID="generate-add-sources" />
          <ListRow icon="search" label={WORDS.research_the_web} detail={WORDS.needs_sources_research_hint} onPress={() => close(() => router.push({ pathname: "/notebook/[id]/research", params: { id: String(notebookId) } }))} testID="generate-research" />
        </View>
      </View>
    );
  }

  return (
    <GenerateForm
      key={kind}
      kind={kind}
      notebookId={notebookId}
      notebookTitle={notebook.data?.title || "Untitled notebook"}
      sources={list}
      page={pages.page}
      go={pages.push}
      back={pages.back}
      first={pages.depth === 1}
      state={state}
      setState={setState}
      close={close}
    />
  );
}

function GenerateForm({
  kind,
  notebookId,
  notebookTitle,
  sources,
  page,
  go,
  back,
  first,
  state: given,
  setState: setGiven,
  close,
}: {
  kind: StudioKind;
  notebookId: number;
  notebookTitle: string;
  sources: NotebookSource[];
  page: Page;
  go: (page: Page) => void;
  back: () => void;
  first: boolean;
  state: StudioDialogState | null;
  setState: (s: StudioDialogState | null) => void;
  close: SheetContentProps["close"];
}) {
  const st = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { scope } = useStudioScope(notebookId);
  const tile = studioTile(kind);
  const enabledIds = sources.filter((s) => s.enabled).map((s) => s.id);
  const state = given ?? initialDialogState(kind, enabledIds);
  const setState = (next: StudioDialogState | ((s: StudioDialogState) => StudioDialogState)) => setGiven(typeof next === "function" ? next(state) : next);
  const [requestId] = useState(newRequestId);
  const [error, setError] = useState<string | null>(null);
  const mutations = useStudioMutations(scope);
  const submitting = mutations.generate.isPending;
  const showSubmitting = useDelayedFlag(submitting);

  // Ideas: three at a time from the backend's pool, the first group chosen per open.
  const variant = suggestionVariant(kind, state.options);
  const suggestions = useSuggestions(scope, kind, variant, state.language, state.sourceIds.length > 0);
  const rotationKey = `${notebookId}:${kind}:${variant}:${state.language}`;
  const [rotations, setRotations] = useState<Record<string, RotationState>>({});
  // Each kind/variant/language opens on the next group of three once per open of the sheet:
  // claimed after the saved counters are read, kept in state (the React Compiler rule).
  const claimedRef = useRef(new Map<string, number>());
  const [claimed, setClaimed] = useState<ReadonlyMap<string, number>>(() => new Map());
  useEffect(() => {
    let live = true;
    void loadRotationCounters().then(() => {
      if (!live || claimedRef.current.has(rotationKey)) return;
      claimedRef.current.set(rotationKey, claimOpenOffset(rotationKey));
      setClaimed(new Map(claimedRef.current));
    });
    return () => {
      live = false;
    };
  }, [rotationKey]);
  const rotation = rotations[rotationKey] ?? startRotation(claimed.get(rotationKey) ?? 0);
  const pool = suggestions.data?.pool?.length ? suggestions.data.pool : (suggestions.data?.suggestions ?? []);
  const examples = suggestions.data?.examples?.length ? suggestions.data.examples : suggestions.data?.placeholder ? [suggestions.data.placeholder] : [];
  const { suggestions: ideas, placeholder: examplePlaceholder } = suggestionWindow(pool, examples, rotation.offset);
  const [refreshing, setRefreshing] = useState(false);
  const refreshingRef = useRef(false);
  const moreIdeas = async () => {
    if (refreshingRef.current) return;
    const next = advanceRotation(rotation, pool.length);
    if (!next.exhausted) {
      setRotations((all) => ({ ...all, [rotationKey]: next.state }));
      return;
    }
    refreshingRef.current = true;
    setRefreshing(true);
    try {
      const fresh = await calls.suggestions(notebookId, kind, { variant, language: state.language, refresh: true });
      queryClient.setQueryData(suggestionsKey(scope, kind, variant, state.language), fresh);
      setRotations((all) => ({ ...all, [rotationKey]: startRotation(0) }));
    } catch {
      toast(WORDS.more_ideas_failed, { error: true });
    } finally {
      refreshingRef.current = false;
      setRefreshing(false);
    }
  };

  // Report templates: the first of the chosen format is preselected.
  const templates = useReportTemplates(scope, kind === "report");
  const reportFormat = state.options.format;
  const visibleTemplates = (templates.data ?? []).filter((t) => t.format === reportFormat);
  useEffect(() => {
    if (kind !== "report" || !templates.data) return;
    const current = templates.data.find((t) => t.key === state.templateKey);
    if (current && current.format === reportFormat) return;
    const firstOf = templates.data.find((t) => t.format === reportFormat) ?? null;
    setGiven({ ...state, templateKey: firstOf?.key ?? null, templatePrompt: firstOf?.prompt ?? null });
    // Only the format and the list decide the preselection.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, templates.data, reportFormat]);

  const podcastLanguages = usePodcastLanguages(kind === "audio");
  const languages: readonly string[] = kind === "audio" ? ((podcastLanguages.data as { languages?: string[] } | undefined)?.languages ?? []) : STUDIO_LANGUAGES;

  const setOption = (field: string, value: string) => setState((s) => ({ ...s, options: { ...s.options, [field]: value } }));

  const submit = async () => {
    if (state.sourceIds.length === 0) {
      setError(WORDS.choose_sources);
      return;
    }
    setError(null);
    try {
      await mutations.generate.mutateAsync(buildStudioRequest(state, { enabledSourceIds: enabledIds, title: `${KINDS[kind].label}: ${notebookTitle}`, requestId }));
      feel("approve");
      close(() => toast(WORDS.generation_started));
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : WORDS.generate_failed);
    }
  };

  if (page === "sources") {
    return <SourcesPage sources={sources} selected={state.sourceIds} onBack={back} onClose={() => close()} onConfirm={(ids) => setState((s) => ({ ...s, sourceIds: ids }))} />;
  }
  if (page === "language") {
    return (
      <View>
        <SheetHeader title={FIELDS.language} onBack={back} onClose={() => close()} testID="generate-language" />
        <ScrollView style={st.pageScroll}>
          <Choice label={WORDS.language_default} selected={!state.language} onPress={() => setState((s) => ({ ...s, language: "" }))} testID="generate-language-default" />
          {languages.map((tag) => (
            <Choice key={tag} label={languageName(tag)} selected={state.language === tag} onPress={() => setState((s) => ({ ...s, language: tag }))} testID={`generate-language-${tag}`} />
          ))}
        </ScrollView>
      </View>
    );
  }
  if (page === "template") {
    const template = visibleTemplates.find((t) => t.key === state.templateKey);
    return (
      <TemplatePage
        template={template ?? null}
        prompt={state.templatePrompt ?? ""}
        onPrompt={(prompt) => setState((s) => ({ ...s, templatePrompt: prompt }))}
        onBack={back}
        onClose={() => close()}
        onSaved={(saved) => queryClient.setQueryData(reportTemplatesKey(scope), saved)}
      />
    );
  }

  const words = KINDS[kind];
  return (
    <View style={st.sheet}>
      <SheetHeader title={words.dialog_title} onBack={first ? undefined : back} onClose={() => close()} testID="generate-form" />
      <ScrollView style={st.scroll} contentContainerStyle={st.body} keyboardShouldPersistTaps="handled" testID="generate-form-body">
        <Text tone="muted">{words.description}</Text>

        {tile.groups.map((group) => {
          if (kind === "report" && group.field === "file_type" && reportFormat !== "document") return null;
          return <OptionGroup key={group.field} kind={kind} group={group} value={state.options[group.field]} onChange={(v) => setOption(group.field, v)} />;
        })}
        {kind === "video" && state.options.visual_style === "custom" ? (
          <TextInput
            testID="generate-style-prompt"
            accessibilityLabel={WORDS.custom_style_label}
            value={state.stylePrompt ?? ""}
            onChangeText={(text) => setState((s) => ({ ...s, stylePrompt: text }))}
            placeholder={WORDS.custom_style_placeholder}
            placeholderTextColor={colors.mutedFg}
            maxLength={CUSTOM_STYLE_MAX_CHARS}
            multiline
            style={[st.input, { color: colors.fg, borderColor: colors.input }]}
            maxFontSizeMultiplier={MAX_FONT_SCALE}
          />
        ) : null}

        {kind === "report" && visibleTemplates.length ? (
          <View style={st.group}>
            <Text variant="label">{FIELDS.template}</Text>
            {visibleTemplates.map((template) => {
              const selected = template.key === state.templateKey;
              const title = template.customized ? template.title : (TEMPLATES[template.key]?.title ?? template.title);
              const description = template.customized ? template.description : (TEMPLATES[template.key]?.description ?? template.description);
              return (
                <View key={template.key} style={[st.card, selected && { borderColor: colors.brand, backgroundColor: colors.panel }]}>
                  <Pressable
                    testID={`generate-template-${template.key}`}
                    accessibilityRole="button"
                    accessibilityLabel={title}
                    accessibilityHint={description}
                    aria-selected={selected}
                    accessibilityState={{ selected }}
                    onPress={() => setState((s) => (selected ? { ...s, templateKey: null, templatePrompt: null } : { ...s, templateKey: template.key, templatePrompt: template.prompt }))}
                    style={st.cardBody}
                  >
                    <Text variant="label">
                      {selected ? "✓ " : ""}
                      {title}
                    </Text>
                    <Text variant="caption" tone="muted">
                      {description}
                    </Text>
                  </Pressable>
                  <IconButton
                    icon="pencil"
                    label={WORDS.edit_template(title)}
                    testID={`generate-template-edit-${template.key}`}
                    onPress={() => {
                      setState((s) => ({ ...s, templateKey: template.key, templatePrompt: s.templateKey === template.key && s.templatePrompt ? s.templatePrompt : template.prompt }));
                      go("template");
                    }}
                  />
                </View>
              );
            })}
          </View>
        ) : null}

        <View style={st.group}>
          {tile.language ? <ListRow icon="globe" label={FIELDS.language} detail={state.language ? languageName(state.language) : WORDS.language_default} onPress={() => go("language")} testID="generate-language-row" /> : null}
          <ListRow icon="document" label={WORDS.sources} detail={WORDS.source_count(state.sourceIds.length)} onPress={() => go("sources")} testID="generate-sources-row" />
        </View>

        <View style={st.group}>
          <Text variant="label" nativeID="generate-focus-label">
            {words.focus_label}
          </Text>
          {!suggestions.isLoading && ideas.length > 0 ? (
            <View style={st.ideasRow}>
              <Text variant="caption" tone="muted">
                {words.ideas_label}
              </Text>
              <Pressable testID="generate-more-ideas" accessibilityRole="button" accessibilityLabel={WORDS.more_ideas} aria-busy={refreshing} onPress={() => void moreIdeas()} style={st.moreIdeas}>
                <Icon name="refresh" size={12} color={colors.mutedFg} />
                <Text variant="caption" tone="muted">
                  {WORDS.more_ideas}
                </Text>
              </Pressable>
            </View>
          ) : null}
          {kind === "video" && !suggestions.isLoading && ideas.length > 0 ? (
            <FocusCards suggestions={ideas} focus={state.focus} onPick={(idea) => setState((s) => ({ ...s, focus: idea }))} onCustom={() => setState((s) => ({ ...s, focus: ideas.includes(s.focus.trim()) ? "" : s.focus }))} />
          ) : null}
          <TextInput
            testID="generate-focus"
            accessibilityLabel={words.focus_label}
            accessibilityLabelledBy="generate-focus-label"
            value={state.focus}
            onChangeText={(text) => setState((s) => ({ ...s, focus: text }))}
            placeholder={examplePlaceholder ? WORDS.focus_example(examplePlaceholder) : words.focus_placeholder}
            placeholderTextColor={colors.mutedFg}
            maxLength={FOCUS_MAX_CHARS}
            multiline
            style={[st.input, st.focus, { color: colors.fg, borderColor: colors.input }]}
            maxFontSizeMultiplier={MAX_FONT_SCALE}
          />
          {kind !== "video" && !suggestions.isLoading && ideas.length > 0 ? (
            <View style={st.chips}>
              {ideas.map((idea, i) => (
                <Pressable key={idea} testID={`generate-idea-${i}`} accessibilityRole="button" accessibilityLabel={idea} onPress={() => setState((s) => ({ ...s, focus: appendSuggestion(s.focus, idea) }))} style={[st.chip, { borderColor: colors.border }]}>
                  <Icon name="studio" size={12} color={colors.mutedFg} />
                  <Text variant="caption" tone="muted" numberOfLines={2} style={{ flexShrink: 1 }}>
                    {idea}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>

      </ScrollView>
      {/* Generate now stays in reach under the options, however long they are (the web's dialog footer). */}
      <View style={[st.footer, { borderTopColor: colors.border }]}>
        {error ? (
          <Text tone="danger" variant="small" accessibilityLiveRegion="assertive" testID="generate-error">
            {error}
          </Text>
        ) : null}
        <View style={st.actions}>
          <Button kind="ghost" label="Cancel" onPress={() => close()} testID="generate-cancel" style={{ flex: 1 }} />
          <Button kind="primary" label={WORDS.generate_now} onPress={() => void submit()} busy={showSubmitting} disabled={submitting || state.sourceIds.length === 0 || needsStyleDescription(state)} testID="generate-now" style={{ flex: 2 }} />
        </View>
      </View>
    </View>
  );
}

/** One option group: described cards, pills (with "Default: X" beside the label), or a sideways row of pictures. */
function OptionGroup({ kind, group, value, onChange }: { kind: StudioKind; group: StudioOptionGroup; value: string; onChange: (value: string) => void }) {
  const st = useStyles();
  const { colors } = useTheme();
  const label = FIELDS[group.field] ?? group.field;
  const words = OPTIONS[kind]?.[group.field] ?? {};
  const name = (v: string) => words[v]?.label ?? v;
  const withDefault = (v: string) => (v === group.defaultValue ? `${name(v)} ${WORDS.default_suffix}` : name(v));
  return (
    <View style={st.group} testID={`generate-group-${group.field}`}>
      <View style={st.labelRow}>
        <Text variant="label" accessibilityRole="header">
          {label}
        </Text>
        {group.presentation === "segments" ? (
          <Text variant="caption" tone="muted">
            {WORDS.default_is(name(group.defaultValue))}
          </Text>
        ) : null}
      </View>
      {group.presentation === "segments" ? (
        <Segmented value={value} onChange={onChange} label={label} testID={`generate-segments-${group.field}`} options={group.values.map((v) => ({ value: v, label: name(v), testID: `generate-option-${group.field}-${v}` }))} />
      ) : group.presentation === "cards" ? (
        <View style={{ gap: space[2] }}>
          {group.values.map((v) => {
            const selected = v === value;
            return (
              <Pressable
                key={v}
                testID={`generate-option-${group.field}-${v}`}
                accessibilityRole="button"
                accessibilityLabel={withDefault(v)}
                accessibilityHint={words[v]?.description}
                aria-selected={selected}
                accessibilityState={{ selected }}
                onPress={() => {
                  feel("choice");
                  onChange(v);
                }}
                style={[st.card, st.cardBody, st.cardColumn, selected && { borderColor: colors.brand, backgroundColor: colors.panel }]}
              >
                <Text variant="label">
                  {selected ? "✓ " : ""}
                  {withDefault(v)}
                </Text>
                {words[v]?.description ? (
                  <Text variant="caption" tone="muted">
                    {words[v].description}
                  </Text>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.gallery} accessibilityLabel={label}>
          {group.values.map((v) => {
            const selected = v === value;
            const square = group.previewShape === "square";
            return (
              <Pressable
                key={v}
                testID={`generate-option-${group.field}-${v}`}
                accessibilityRole="button"
                accessibilityLabel={withDefault(v)}
                accessibilityHint={words[v]?.description}
                aria-selected={selected}
                accessibilityState={{ selected }}
                onPress={() => {
                  feel("choice");
                  onChange(v);
                }}
                style={[st.picture, square && st.pictureSquare, { borderColor: selected ? colors.brand : colors.border }, selected && { backgroundColor: colors.panel }]}
              >
                {group.previews?.[v] ? <Image source={{ uri: websiteUrl(group.previews[v]) }} style={[st.preview, square && st.previewSquare, { backgroundColor: colors.muted }]} contentFit="cover" accessible={false} /> : null}
                <Text variant="caption" numberOfLines={1} style={{ fontWeight: "600" }}>
                  {selected ? "✓ " : ""}
                  {name(v)}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      )}
    </View>
  );
}

/** Video: suggested topics as cards, plus "Custom topic" for one's own (the web's focus-cards.tsx). */
function FocusCards({ suggestions, focus, onPick, onCustom }: { suggestions: readonly string[]; focus: string; onPick: (s: string) => void; onCustom: () => void }) {
  const st = useStyles();
  const { colors } = useTheme();
  const chosen = suggestions.find((s) => s === focus.trim()) ?? null;
  return (
    <View style={{ gap: space[2] }} testID="generate-focus-cards">
      {suggestions.map((s, i) => {
        const selected = s === chosen;
        return (
          <Pressable key={s} testID={`generate-idea-${i}`} accessibilityRole="button" accessibilityLabel={s} aria-selected={selected} accessibilityState={{ selected }} onPress={() => onPick(s)} style={[st.card, st.cardBody, st.cardColumn, selected && { borderColor: colors.brand, backgroundColor: colors.panel }]}>
            <Text variant="small">
              {selected ? "✓ " : ""}
              {s}
            </Text>
          </Pressable>
        );
      })}
      <Pressable testID="generate-custom-topic" accessibilityRole="button" accessibilityLabel={WORDS.custom_topic} accessibilityHint={WORDS.custom_topic_description} aria-selected={chosen === null} accessibilityState={{ selected: chosen === null }} onPress={onCustom} style={[st.card, st.cardBody, st.cardColumn, chosen === null && { borderColor: colors.brand, backgroundColor: colors.panel }]}>
        <Text variant="label">
          {chosen === null ? "✓ " : ""}
          {WORDS.custom_topic}
        </Text>
        <Text variant="caption" tone="muted">
          {WORDS.custom_topic_description}
        </Text>
      </Pressable>
    </View>
  );
}

function SourcesPage({ sources, selected, onBack, onClose, onConfirm }: { sources: NotebookSource[]; selected: number[]; onBack: () => void; onClose: () => void; onConfirm: (ids: number[]) => void }) {
  const st = useStyles();
  const [draft, setDraft] = useState(() => new Set(selected));
  const all = sources.length > 0 && sources.every((s) => draft.has(s.id));
  const toggle = (id: number) =>
    setDraft((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  return (
    <View style={st.sheet}>
      <SheetHeader title={WORDS.sources} onBack={onBack} onClose={onClose} testID="generate-sources" />
      <ScrollView style={st.scroll}>
        <Choice label={WORDS.select_all} selected={all} checkbox onPress={() => setDraft(all ? new Set() : new Set(sources.map((s) => s.id)))} testID="generate-sources-all" />
        {sources.map((source) => (
          <Choice key={source.id} label={source.title} icon={source.kind === "folder" ? "folder" : "document"} selected={draft.has(source.id)} checkbox onPress={() => toggle(source.id)} testID={`generate-source-${source.id}`} />
        ))}
      </ScrollView>
      <View style={[st.actions, { paddingHorizontal: space[4] }]}>
        <Button
          label={WORDS.confirm}
          disabled={draft.size === 0}
          onPress={() => {
            onConfirm([...draft]);
            onBack();
          }}
          testID="generate-sources-confirm"
          style={{ flex: 1 }}
        />
      </View>
    </View>
  );
}

function TemplatePage({ template, prompt, onPrompt, onBack, onClose, onSaved }: { template: Schemas["ReportTemplateRead"] | null; prompt: string; onPrompt: (p: string) => void; onBack: () => void; onClose: () => void; onSaved: (t: Schemas["ReportTemplateRead"][]) => void }) {
  const st = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const title = template ? (template.customized ? template.title : (TEMPLATES[template.key]?.title ?? template.title)) : FIELDS.template;
  const save = async () => {
    if (!template || !prompt.trim()) return;
    setSaving(true);
    try {
      onSaved(await calls.saveReportTemplate(template.key, { title: template.title, description: template.description, prompt: prompt.trim() }));
      toast(WORDS.template_saved);
    } catch {
      toast(WORDS.template_save_failed, { error: true });
    } finally {
      setSaving(false);
    }
  };
  return (
    <View style={st.sheet}>
      <SheetHeader title={title} onBack={onBack} onClose={onClose} testID="generate-template" />
      <ScrollView style={st.scroll} contentContainerStyle={st.body} keyboardShouldPersistTaps="handled">
        <Text variant="label">{WORDS.template_prompt}</Text>
        <TextInput testID="generate-template-prompt" accessibilityLabel={WORDS.template_prompt} value={prompt} onChangeText={onPrompt} maxLength={TEMPLATE_PROMPT_MAX_CHARS} multiline style={[st.input, st.tall, { color: colors.fg, borderColor: colors.input }]} maxFontSizeMultiplier={MAX_FONT_SCALE} />
        <Text variant="caption" tone="muted">
          Edits apply to this report; Save as default keeps them for your next reports.
        </Text>
        <View style={st.actions}>
          <Button kind="outline" label={WORDS.template_save_default} onPress={() => void save()} busy={saving} disabled={saving || !prompt.trim()} testID="generate-template-save" style={{ flex: 1 }} />
        </View>
      </ScrollView>
    </View>
  );
}

function Choice({ label, selected, onPress, testID, icon, checkbox }: { label: string; selected: boolean; onPress: () => void; testID: string; icon?: "folder" | "document"; checkbox?: boolean }) {
  const { colors } = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole={checkbox ? "checkbox" : "radio"}
      accessibilityLabel={label}
      aria-selected={selected}
      aria-checked={selected}
      accessibilityState={{ selected, checked: selected }}
      onPress={() => {
        feel("choice");
        onPress();
      }}
      style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: space[3], minHeight: TOUCH + 4, paddingHorizontal: space[4] }, pressed && { backgroundColor: colors.muted }]}
    >
      {icon ? <Icon name={icon} size={18} color={colors.mutedFg} /> : null}
      <Text style={{ flex: 1 }} numberOfLines={2}>
        {label}
      </Text>
      <Icon name={selected ? (checkbox ? "checked" : "check") : checkbox ? "unchecked" : "check"} size={20} color={selected ? colors.fg : checkbox ? colors.mutedFg : "transparent"} />
    </Pressable>
  );
}

const grid = {
  grid: { flexDirection: "row" as const, flexWrap: "wrap" as const, gap: space[2], padding: space[4] },
  tile: { width: "48%" as const, flexGrow: 1, minHeight: 56, borderRadius: radius.md, borderWidth: 1, padding: space[3], flexDirection: "row" as const, alignItems: "center" as const, gap: space[2] },
};

const form = { body: { padding: space[4], gap: space[3] } };

const useStyles = makeStyles((c) => ({
  sheet: { maxHeight: "100%", flexShrink: 1 },
  scroll: { flexGrow: 0, flexShrink: 1 },
  footer: { paddingHorizontal: space[4], paddingTop: space[2], gap: space[2], borderTopWidth: 1 },
  pageScroll: { flexGrow: 0, paddingVertical: space[2] },
  body: { padding: space[4], gap: space[4] },
  group: { gap: space[2] },
  labelRow: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: space[3] },
  card: { borderRadius: radius.md, borderWidth: 1, borderColor: c.border, flexDirection: "row", alignItems: "center" },
  cardBody: { flex: 1, padding: space[3], gap: 2, minHeight: TOUCH },
  /** A described choice: its name, then its description under it. */
  cardColumn: { flexDirection: "column", alignItems: "stretch", justifyContent: "center" },
  gallery: { gap: space[2], paddingVertical: 2 },
  picture: { width: 128, borderRadius: radius.md, borderWidth: 1, padding: 6, gap: 6 },
  pictureSquare: { width: 112 },
  preview: { width: "100%", aspectRatio: 16 / 9, borderRadius: radius.sm },
  previewSquare: { aspectRatio: 1 },
  input: { ...type.body, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space[3], paddingVertical: space[2], minHeight: 56, textAlignVertical: "top" },
  focus: { minHeight: 80 },
  tall: { minHeight: 160 },
  ideasRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  moreIdeas: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 32, paddingHorizontal: space[2] },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  chip: { flexDirection: "row", alignItems: "center", gap: 4, borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: space[3], paddingVertical: 6, maxWidth: "100%" },
  actions: { flexDirection: "row", gap: space[2], paddingTop: space[1], paddingBottom: space[2] },
}));
