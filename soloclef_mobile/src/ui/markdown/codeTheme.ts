// Code colours: the web's (react-syntax-highlighter's materialLight and
// materialDark, the website's components/assistant-ui/markdown-code-block.tsx)
// by Prism token type. Where the web's colour is under WCAG AA (4.5:1) on the
// code block's background (the web's --accent: #f5f5f5 light, #262626 dark)
// it is moved towards black (light) or white (dark) until it passes; the web's
// value is in the comment. tests/markdown-render.test.tsx checks each one.
//
// A run takes the colour of its innermost token type that has one (as CSS
// does with Prism's nested spans), else the base colour.

export type CodeColors = { base: string; background: string; byType: Record<string, string>; bold: Set<string> };

const lightType: Record<string, string> = {
  atrule: "#774af5", // #7c4dff
  "attr-name": "#28797f", // #39adb5
  "attr-value": "#94621f", // #f6a434
  attribute: "#94621f", // #f6a434
  boolean: "#774af5", // #7c4dff
  builtin: "#28797f", // #39adb5
  cdata: "#28797f",
  char: "#28797f",
  class: "#28797f",
  "class-name": "#53709e", // #6182b8
  comment: "#636f75", // #aabfc9
  constant: "#774af5",
  deleted: "#ce3330", // #e53935
  doctype: "#636f75",
  entity: "#ce3330",
  function: "#774af5",
  hexcode: "#b24e33", // #f76d47
  id: "#774af5",
  important: "#774af5",
  inserted: "#28797f",
  keyword: "#774af5",
  number: "#b24e33", // #f76d47
  operator: "#28797f",
  prolog: "#636f75",
  property: "#28797f",
  "pseudo-class": "#94621f",
  "pseudo-element": "#94621f",
  punctuation: "#28797f",
  regex: "#53709e",
  selector: "#ce3330",
  string: "#94621f",
  symbol: "#774af5",
  tag: "#ce3330",
  unit: "#b24e33",
  url: "#ce3330",
  variable: "#ce3330",
};

const darkType: Record<string, string> = {
  atrule: "#c792ea",
  "attr-name": "#ffcb6b",
  "attr-value": "#a5e844",
  attribute: "#a5e844",
  boolean: "#c792ea",
  builtin: "#ffcb6b",
  cdata: "#80cbc4",
  char: "#80cbc4",
  class: "#ffcb6b",
  "class-name": "#f2ff00",
  comment: "#909090", // #616161
  constant: "#c792ea",
  deleted: "#ff6666",
  doctype: "#909090", // #616161
  entity: "#ff6666",
  function: "#c792ea",
  hexcode: "#f2ff00",
  id: "#c792ea",
  important: "#c792ea",
  inserted: "#80cbc4",
  keyword: "#c792ea",
  number: "#fd9170",
  operator: "#89ddff",
  prolog: "#909090", // #616161
  property: "#80cbc4",
  "pseudo-class": "#a5e844",
  "pseudo-element": "#a5e844",
  punctuation: "#89ddff",
  regex: "#f2ff00",
  selector: "#ff6666",
  string: "#a5e844",
  symbol: "#c792ea",
  tag: "#ff6666",
  unit: "#fd9170",
  url: "#ff6666",
  variable: "#ff6666",
};

const BOLD = new Set(["id", "important"]);

export const codeColors: Record<"light" | "dark", CodeColors> = {
  // Base #627076 for the web's #90a4ae.
  light: { base: "#627076", background: "#f5f5f5", byType: lightType, bold: BOLD },
  dark: { base: "#eeeeee", background: "#262626", byType: darkType, bold: BOLD },
};

/** The colour of a run whose token types are `types`, innermost last. */
export function colorOf(theme: CodeColors, types: string[]): string {
  for (let i = types.length - 1; i >= 0; i -= 1) {
    const c = theme.byType[types[i]];
    if (c) return c;
  }
  return theme.base;
}
