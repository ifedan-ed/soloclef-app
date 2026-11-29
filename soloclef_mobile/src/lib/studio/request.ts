// What a Generate sheet holds while a person chooses, and the request it
// becomes: a port of the web's studio-request.ts and suggestion-rotation.ts
// (the website's features/notebooks/lib), kept identical body for body
// (tests/web/studio.test.ts runs the web's own files against this).
import { readPref, writePref } from "../storage/prefs";
import { CUSTOM_STYLE_MAX_CHARS, defaultOptions, studioTile, type StudioKind } from "./catalog";

export interface StudioDialogState {
  kind: StudioKind;
  options: Record<string, string>;
  language: string;
  focus: string;
  /** The notebook source ids ticked for this one output. */
  sourceIds: number[];
  /** Video only: the person's own look, sent when the style is "custom". */
  stylePrompt?: string;
  /** Report only: the template chosen and its (possibly edited) instructions. */
  templateKey?: string | null;
  templatePrompt?: string | null;
}

export type StudioRequestBody = Record<string, unknown> & { kind: StudioKind };

export function initialDialogState(kind: StudioKind, sourceIds: number[]): StudioDialogState {
  return { kind, options: defaultOptions(kind), language: "", focus: "", sourceIds: [...sourceIds], templateKey: null, templatePrompt: null, stylePrompt: "" };
}

/** A custom video style with no description cannot be generated. */
export function needsStyleDescription(state: StudioDialogState): boolean {
  return state.kind === "video" && state.options.visual_style === "custom" && !(state.stylePrompt ?? "").trim();
}

/** Append a suggestion to the focus text without doubling it up. */
export function appendSuggestion(focus: string, suggestion: string): string {
  const current = focus.trim();
  if (!current) return suggestion;
  if (current.includes(suggestion)) return current;
  return `${current}${/[.!?]$/.test(current) ? "" : "."} ${suggestion}`;
}

/** The languages offered for written and narrated outputs (audio uses its provider's list). */
export const STUDIO_LANGUAGES = ["en", "es", "pt", "fr", "de", "it", "hi", "ko", "zh", "ja", "ar", "ru"] as const;

/** English names: Hermes has no Intl.DisplayNames, which the web uses for these. */
const LANGUAGE_NAMES: Record<string, string> = { en: "English", es: "Spanish", pt: "Portuguese", fr: "French", de: "German", it: "Italian", hi: "Hindi", ko: "Korean", zh: "Chinese", ja: "Japanese", ar: "Arabic", ru: "Russian" };

/** A language's name as the picker shows it: the phone's own name for it when it has one, else the English name. */
export function languageName(tag: string): string {
  try {
    const DisplayNames = (Intl as unknown as { DisplayNames?: new (locales: string[], options: { type: string }) => { of: (tag: string) => string | undefined } }).DisplayNames;
    if (DisplayNames) {
      const name = new DisplayNames([], { type: "language" }).of(tag);
      if (name && name !== tag) return name;
    }
  } catch {
    // No Intl.DisplayNames (Hermes): the table below.
  }
  const base = tag.toLowerCase().split(/[-_]/)[0];
  return LANGUAGE_NAMES[tag.toLowerCase()] ?? LANGUAGE_NAMES[base] ?? tag;
}

/**
 * Audio takes the BCP-47 tag its voice catalogue is keyed by; every other
 * generator reads the language inside a prompt, where "Spanish" is clearer
 * than "es" (the web sends Intl.DisplayNames(["en"])'s name). Empty means
 * the generator's default.
 */
export function languageForRequest(kind: StudioKind, tag: string): string | null {
  const trimmed = tag.trim();
  if (!trimmed) return null;
  if (kind === "audio") return trimmed;
  const english = englishName(trimmed);
  if (english) return english;
  const base = trimmed.toLowerCase().split(/[-_]/)[0];
  return LANGUAGE_NAMES[trimmed.toLowerCase()] ?? LANGUAGE_NAMES[base] ?? trimmed;
}

/** Intl's English name for a tag where the phone has Intl.DisplayNames (the web's way), else null. */
function englishName(tag: string): string | null {
  try {
    const DisplayNames = (Intl as unknown as { DisplayNames?: new (locales: string[], options: { type: string }) => { of: (tag: string) => string | undefined } }).DisplayNames;
    return DisplayNames ? (new DisplayNames(["en"], { type: "language" }).of(tag) ?? null) : null;
  } catch {
    return null;
  }
}

/**
 * The generate request for a sheet. Only presets the backend knows for this
 * kind are sent; the file type only for document reports; the source list
 * only when it differs from "every enabled source", so the default stays
 * "whatever the notebook has enabled".
 */
export function buildStudioRequest(state: StudioDialogState, { enabledSourceIds, title, requestId }: { enabledSourceIds: number[]; title: string; requestId: string }): StudioRequestBody {
  const body: StudioRequestBody = { kind: state.kind, title, request_id: requestId };
  for (const group of studioTile(state.kind).groups) {
    const value = state.options[group.field];
    body[group.field] = group.values.includes(value) ? value : group.defaultValue;
  }
  if (state.kind === "report") {
    if (body.format !== "document") delete body.file_type;
    if (state.templateKey) body.template_key = state.templateKey;
    const prompt = state.templatePrompt?.trim();
    if (prompt) body.template_prompt = prompt;
  }
  if (state.kind === "video" && body.visual_style === "custom") {
    body.style_prompt = (state.stylePrompt ?? "").trim().replace(/\s+/g, " ").slice(0, CUSTOM_STYLE_MAX_CHARS);
  }
  const focus = state.focus.trim();
  if (focus) body.focus = focus;
  const language = languageForRequest(state.kind, state.language);
  if (language) body.language = language;

  const chosen = [...new Set(state.sourceIds)].sort((a, b) => a - b);
  const enabled = [...new Set(enabledSourceIds)].sort((a, b) => a - b);
  const sameAsEnabled = chosen.length === enabled.length && chosen.every((id, index) => id === enabled[index]);
  if (!sameAsEnabled) body.source_ids = chosen;
  return body;
}

/** The request id the server dedupes a double tap by: 32 characters of [A-Za-z0-9]. */
export function newRequestId(random: () => number = Math.random): string {
  const cryptoObj = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (cryptoObj?.randomUUID) return cryptoObj.randomUUID().replaceAll("-", "");
  let out = Date.now().toString(36);
  while (out.length < 32) out += Math.floor(random() * 36).toString(36);
  return out.slice(0, 32);
}

/** The "Try again" request for a failed output: its own options, a new id. */
export function retryRequest(output: { kind: StudioKind; title: string; options: Record<string, unknown> }): StudioRequestBody {
  return { ...output.options, kind: output.kind, title: output.title, request_id: newRequestId() };
}

// --- Suggestions: three ideas at a time from the pool the backend caches ---

/** Three ideas at a time (the web's SUGGESTION_WINDOW). docs/limits.md, "Studio". */
export const SUGGESTION_WINDOW = 3;

/** The option whose value changes what a good idea is. */
const VARIANT_FIELD: Partial<Record<StudioKind, string>> = { audio: "format", video: "format", report: "format", slides: "format", flashcards: "difficulty", quiz: "difficulty" };

export function suggestionVariant(kind: StudioKind, options: Record<string, string>): string {
  const field = VARIANT_FIELD[kind];
  return field ? (options[field] ?? "") : "";
}

function modulo(value: number, size: number): number {
  return ((value % size) + size) % size;
}

/** Three distinct ideas from the pool for `offset`, wrapping round it. */
export function suggestionWindow(pool: readonly string[], examples: readonly string[], offset: number): { suggestions: string[]; placeholder: string | null } {
  const size = pool.length;
  const suggestions = size >= SUGGESTION_WINDOW ? Array.from({ length: SUGGESTION_WINDOW }, (_, i) => pool[modulo(offset * SUGGESTION_WINDOW + i, size)]) : [...pool];
  const placeholder = examples.length ? examples[modulo(offset, examples.length)] : null;
  return { suggestions, placeholder };
}

export function windowCount(poolSize: number): number {
  return Math.max(1, Math.ceil(poolSize / SUGGESTION_WINDOW));
}

export interface RotationState {
  offset: number;
  /** Groups of three shown since the pool was last generated. */
  seen: number;
}

export function startRotation(offset: number): RotationState {
  return { offset, seen: 1 };
}

/** The next group, or `exhausted` once every group of this pool was shown. */
export function advanceRotation(state: RotationState, poolSize: number): { state: RotationState; exhausted: boolean } {
  if (state.seen < windowCount(poolSize)) return { state: { offset: state.offset + 1, seen: state.seen + 1 }, exhausted: false };
  return { state, exhausted: true };
}

const memoryCounters = new Map<string, number>();
const ROTATION_PREF = "studio-ideas-open";
let loaded: Promise<void> | null = null;

/** The counters last saved (prefs), read once; until then the sheet rotates from zero. */
export function loadRotationCounters(): Promise<void> {
  if (!loaded) {
    loaded = readPref<Record<string, number>>(ROTATION_PREF).then((saved) => {
      for (const [key, value] of Object.entries(saved ?? {})) if (!memoryCounters.has(key) && Number.isFinite(value)) memoryCounters.set(key, value);
    });
  }
  return loaded;
}

/**
 * The offset for this open of the sheet, and one more for the next open, so
 * the chips never show the same three first twice running. Remembered on the
 * phone (prefs); without it, for as long as the app stays open.
 */
export function claimOpenOffset(key: string): number {
  const current = memoryCounters.get(key) ?? 0;
  memoryCounters.set(key, (current + 1) % 1_000_000);
  void writePref(ROTATION_PREF, Object.fromEntries(memoryCounters));
  return current;
}

/** For tests. */
export function forgetRotationCounters(): void {
  memoryCounters.clear();
  loaded = null;
}
