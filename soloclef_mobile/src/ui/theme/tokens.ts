// The design tokens: the Soloclef web app's palette (the website's app/
// globals.css, :root and .dark, oklch converted to hex) as named roles, plus
// the app's spacing, corners, type and touch sizes (plan §3.6).
//
// Where the web's own value would fail WCAG AA as text on the app's
// surfaces, the role used for text is a step darker (light) or lighter
// (dark), and says so: tests/theme-contrast.test.ts checks every text tone
// the Text component has on every surface it can sit on (bg, card, panel,
// muted), in both themes.

export interface Palette {
  /** The screen. */
  bg: string;
  /** Text and icons. */
  fg: string;
  /** Cards and sheets. */
  card: string;
  /** Grouped areas behind cards (the web's --panel). */
  panel: string;
  /** Quiet fills: a segmented control's track, chips, a composer. */
  muted: string;
  /** Secondary text. Light: #6b6b6b, not the web's #737373, which is 4.24:1 on --panel. */
  mutedFg: string;
  primary: string;
  primaryFg: string;
  border: string;
  input: string;
  ring: string;
  /** The web's --brand blue, as a fill (progress, a selected pill's dot). */
  brand: string;
  brandFg: string;
  /** Brand blue as text (links, citations). Dark: #51a2ff, as --brand is 3.77:1 on the dark screen. */
  brandText: string;
  destructive: string;
  destructiveFg: string;
  /** Red as text (Delete, an error line). */
  dangerText: string;
  /** Green as text. Light: #147a3a, a step darker than #15803d, which is 4.48:1 on --panel. */
  successText: string;
  /** Amber as text. Light: #a84b07, a step darker than #b45309, which is 4.49:1 on --panel. */
  warningText: string;
  /** The web's --highlight (search matches), always under dark text. */
  highlight: string;
  overlay: string;
  /** A sheet's grabber, a divider on a sheet. */
  grabber: string;
}

export const light: Palette = {
  bg: "#ffffff",
  fg: "#0a0a0a",
  card: "#ffffff",
  panel: "#f2f2f2",
  muted: "#f5f5f5",
  mutedFg: "#6b6b6b",
  primary: "#171717",
  primaryFg: "#fafafa",
  border: "#e5e5e5",
  input: "#e5e5e5",
  ring: "#a1a1a1",
  brand: "#155dfc",
  brandFg: "#fafafa",
  brandText: "#155dfc",
  destructive: "#e7000b",
  destructiveFg: "#fafafa",
  dangerText: "#c10007",
  successText: "#147a3a",
  warningText: "#a84b07",
  highlight: "#fdc700",
  overlay: "rgba(0,0,0,0.4)",
  grabber: "#d4d4d4",
};

export const dark: Palette = {
  bg: "#0a0a0a",
  fg: "#fafafa",
  card: "#171717",
  panel: "#1f1f1f",
  muted: "#262626",
  mutedFg: "#a1a1a1",
  primary: "#fafafa",
  primaryFg: "#171717",
  border: "#333333",
  input: "#333333",
  ring: "#525252",
  brand: "#155dfc",
  brandFg: "#fafafa",
  brandText: "#51a2ff",
  destructive: "#e7000b",
  destructiveFg: "#fafafa",
  dangerText: "#ff6467",
  successText: "#4ade80",
  warningText: "#fbbf24",
  highlight: "#fdc700",
  overlay: "rgba(0,0,0,0.6)",
  grabber: "#525252",
};

/** A 4 pt grid. */
export const space = { 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 8: 32, 10: 40 } as const;

/** The screen's side gutter. */
export const gutter = space[4];

/** Corners: 8, 12 and 16. */
export const radius = { sm: 8, md: 12, lg: 16, pill: 999 } as const;

/** The smallest touch target: 44 pt. */
export const TOUCH = 44;

/** Dynamic Type goes up to 200% (plan §3.6); larger settings stop there. docs/limits.md, "Interface". */
export const MAX_FONT_SCALE = 2;

export const type = {
  title: { fontSize: 28, lineHeight: 34, fontWeight: "700" },
  heading: { fontSize: 20, lineHeight: 26, fontWeight: "600" },
  subheading: { fontSize: 17, lineHeight: 22, fontWeight: "600" },
  body: { fontSize: 16, lineHeight: 22, fontWeight: "400" },
  small: { fontSize: 14, lineHeight: 20, fontWeight: "400" },
  label: { fontSize: 14, lineHeight: 20, fontWeight: "600" },
  caption: { fontSize: 12, lineHeight: 16, fontWeight: "500" },
} as const;

export type TypeVariant = keyof typeof type;
