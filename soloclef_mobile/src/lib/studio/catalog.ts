// The Studio tiles and their option groups (plan §2.5): the same list as the
// web's features/notebooks/lib/studio-catalog.ts, which the
// backend validates against (tests/web/studio.test.ts runs the web's
// own file against this one). Presentation: "cards" are described choices,
// "segments" one-line pills (the default is named beside the field's label),
// "gallery" a sideways row of picture cards whose pictures are the website's
// own (/video-styles/*.svg, /infographic-styles/*.webp).

export const STUDIO_KINDS = ["audio", "video", "report", "slides", "mindmap", "flashcards", "quiz", "data_table", "infographic"] as const;
export type StudioKind = (typeof STUDIO_KINDS)[number];

export function isStudioKind(value: unknown): value is StudioKind {
  return typeof value === "string" && (STUDIO_KINDS as readonly string[]).includes(value);
}

export interface StudioOptionGroup {
  /** The request field the choice is sent as. */
  field: string;
  values: readonly string[];
  defaultValue: string;
  presentation: "cards" | "segments" | "gallery";
  /** Picture by value, for choices easier seen than read: the website's files, by their path (drawn from the chosen server's website, lib/api/server.ts websiteUrl). */
  previews?: Readonly<Record<string, string>>;
  /** The pictures' shape in a gallery: 16:9 unless said otherwise. */
  previewShape?: "wide" | "square";
}

export interface StudioTile {
  kind: StudioKind;
  groups: readonly StudioOptionGroup[];
  /** Offers a language choice (the generator narrates or writes in it). */
  language: boolean;
}

/**
 * The infographic styles the server's poster renderer draws, plus Auto
 * (soloclef_studio/posterrender). An infographic is drawn by code from the
 * material, not by an image model, so the looks only a model could paint
 * (kawaii, clay, anime, bricks) are gone. The list is newer than the copy of
 * the website tests/web/studio.test.ts reads, which names it as the
 * difference.
 */
export const INFOGRAPHIC_STYLES = ["auto", "sketch-note", "editorial", "instructional", "bento-grid", "scientific", "professional"] as const;
export const INFOGRAPHIC_ORIENTATIONS = ["landscape", "portrait", "square"] as const;
export const INFOGRAPHIC_DETAILS = ["concise", "standard", "detailed"] as const;
/** Video looks the renderer can draw; "auto" leaves it to the author, "custom" asks for a description. */
export const VIDEO_STYLES = ["auto", "custom", "classic", "whiteboard", "playful", "dark", "minimal"] as const;
/** A custom video style's description: at most 300 characters (the server's). docs/limits.md, "Studio". */
export const CUSTOM_STYLE_MAX_CHARS = 300;
/** The focus box: at most 2000 characters (the server's). docs/limits.md, "Studio". */
export const FOCUS_MAX_CHARS = 2000;
/** A report template's instructions: at most 4000 characters (the server's). docs/limits.md, "Studio". */
export const TEMPLATE_PROMPT_MAX_CHARS = 4000;
/** An output's title: at most 200 characters (the server's). docs/limits.md, "Studio". */
export const OUTPUT_TITLE_MAX_CHARS = 200;

const previews = (styles: readonly string[], path: (style: string) => string) => Object.fromEntries(styles.map((style) => [style, path(style)]));

/** Every output the backend makes without a chat turn, in the grid's order. */
export const STUDIO_TILES: readonly StudioTile[] = [
  {
    kind: "audio",
    language: true,
    groups: [
      { field: "format", values: ["deep_dive", "brief", "critique", "debate"], defaultValue: "deep_dive", presentation: "cards" },
      { field: "length", values: ["short", "default", "long"], defaultValue: "default", presentation: "segments" },
    ],
  },
  {
    kind: "video",
    language: true,
    groups: [
      { field: "format", values: ["explainer", "short"], defaultValue: "explainer", presentation: "cards" },
      { field: "visual_style", values: VIDEO_STYLES, defaultValue: "auto", presentation: "gallery", previews: previews(VIDEO_STYLES, (s) => `/video-styles/${s}.svg`) },
    ],
  },
  {
    kind: "mindmap",
    language: true,
    groups: [{ field: "detail", values: ["overview", "standard", "detailed"], defaultValue: "standard", presentation: "segments" }],
  },
  {
    kind: "report",
    language: true,
    groups: [
      { field: "format", values: ["document", "interactive"], defaultValue: "document", presentation: "cards" },
      { field: "file_type", values: ["pdf", "docx"], defaultValue: "pdf", presentation: "segments" },
    ],
  },
  {
    kind: "flashcards",
    language: true,
    groups: [
      { field: "count", values: ["fewer", "standard", "more"], defaultValue: "standard", presentation: "segments" },
      { field: "difficulty", values: ["easy", "medium", "hard"], defaultValue: "medium", presentation: "segments" },
    ],
  },
  {
    kind: "quiz",
    language: true,
    groups: [
      { field: "count", values: ["fewer", "standard", "more"], defaultValue: "standard", presentation: "segments" },
      { field: "difficulty", values: ["easy", "medium", "hard"], defaultValue: "medium", presentation: "segments" },
    ],
  },
  {
    kind: "infographic",
    language: true,
    groups: [
      { field: "orientation", values: INFOGRAPHIC_ORIENTATIONS, defaultValue: "landscape", presentation: "segments" },
      { field: "style", values: INFOGRAPHIC_STYLES, defaultValue: "auto", presentation: "gallery", previewShape: "square", previews: previews(INFOGRAPHIC_STYLES, (s) => `/infographic-styles/${s}.webp`) },
      { field: "detail", values: INFOGRAPHIC_DETAILS, defaultValue: "standard", presentation: "segments" },
    ],
  },
  {
    kind: "slides",
    language: true,
    groups: [
      { field: "format", values: ["detailed", "presenter"], defaultValue: "detailed", presentation: "cards" },
      { field: "length", values: ["short", "default", "long"], defaultValue: "default", presentation: "segments" },
    ],
  },
  { kind: "data_table", language: true, groups: [] },
];

export function studioTile(kind: StudioKind): StudioTile {
  const tile = STUDIO_TILES.find((candidate) => candidate.kind === kind);
  if (!tile) throw new Error(`unknown studio kind: ${kind}`);
  return tile;
}

export function defaultOptions(kind: StudioKind): Record<string, string> {
  return Object.fromEntries(studioTile(kind).groups.map((group) => [group.field, group.defaultValue]));
}

/** "8:07" for 487 seconds; hours when needed (the web's formatDuration). */
export function formatDuration(totalSeconds: number): string {
  const seconds = Math.max(0, Math.round(totalSeconds));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = String(seconds % 60).padStart(2, "0");
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}` : `${minutes}:${rest}`;
}

export function isInFlight(status: string): boolean {
  return status === "queued" || status === "running";
}

/** The phases the web has words for; anything else shows the plain status. */
// waiting_for_sandbox: an artifact waits while the account's sandboxes are all in use;
// awaiting_brief: a podcast the chat opened waits for its brief to be approved there.
export const KNOWN_PHASES = ["preparing", "drafting", "authoring", "narrating", "reviewing", "repairing", "rendering", "verifying", "saving", "waiting_for_sandbox", "awaiting_brief"] as const;
export type KnownPhase = (typeof KNOWN_PHASES)[number];

export function knownPhase(phase: string | null | undefined): KnownPhase | null {
  return phase && (KNOWN_PHASES as readonly string[]).includes(phase) ? (phase as KnownPhase) : null;
}
