// Maths as SVG, drawn natively (plan §3.5): MathJax 3's TeX input and SVG
// output on its lite adaptor (no DOM), so it runs on Hermes as in the
// browser build. MathJax is evaluated on the first formula, not at launch
// (the requires below sit inside load()). The SVG is shown with
// react-native-svg's SvgXml (ui/markdown/MathView.tsx); its size and
// baseline come back in em, so one conversion serves every text size.
//
// - A screen asks for a formula with whenMathReady: it is converted between
//   frames, a few at a time (lib/render/slices.ts), never during a paint.
// - A formula MathJax can't read (an unknown command, unbalanced braces)
//   gives null, and the answer shows the TeX in a code block (the plan's
//   fallback), not MathJax's red error text.
// - The last MATH_CACHE_SIZE formulas are kept.
// - The packages: base, ams, newcommand, boldsymbol, color, cancel. KaTeX on
//   the web reads roughly these; mhchem's \ce is not on the web either.

import { inSlices } from "./slices";

export type MathSvg = {
  /** The SVG, without MathJax's per-node data attributes. */
  xml: string;
  /** Size in em of the surrounding text. */
  width: number;
  height: number;
  /** How far the formula reaches below the text's baseline, in em (MathJax's vertical-align, negated). */
  depth: number;
};

/** Formulas kept converted: the last 200. docs/limits.md, "Chat". */
export const MATH_CACHE_SIZE = 200;

/** Longer TeX than this is not converted (it shows as TeX): 4000 characters. docs/limits.md, "Chat". */
export const MATH_MAX_CHARS = 4000;

type Engine = { convert: (tex: string, display: boolean) => string };

let engine: Engine | null = null;

function load(): Engine {
  if (engine) return engine;
  /* eslint-disable @typescript-eslint/no-require-imports */
  const { mathjax } = require("mathjax-full/js/mathjax.js");
  const { TeX } = require("mathjax-full/js/input/tex.js");
  const { SVG } = require("mathjax-full/js/output/svg.js");
  const { liteAdaptor } = require("mathjax-full/js/adaptors/liteAdaptor.js");
  const { RegisterHTMLHandler } = require("mathjax-full/js/handlers/html.js");
  require("mathjax-full/js/input/tex/base/BaseConfiguration.js");
  require("mathjax-full/js/input/tex/ams/AmsConfiguration.js");
  require("mathjax-full/js/input/tex/newcommand/NewcommandConfiguration.js");
  require("mathjax-full/js/input/tex/boldsymbol/BoldsymbolConfiguration.js");
  require("mathjax-full/js/input/tex/color/ColorConfiguration.js");
  require("mathjax-full/js/input/tex/cancel/CancelConfiguration.js");
  /* eslint-enable @typescript-eslint/no-require-imports */
  const adaptor = liteAdaptor();
  RegisterHTMLHandler(adaptor);
  const tex = new TeX({
    packages: ["base", "ams", "newcommand", "boldsymbol", "color", "cancel"],
    // An error is thrown, not drawn in red: the caller falls back to the TeX.
    formatError: (_jax: unknown, error: Error) => {
      throw error;
    },
  });
  const svg = new SVG({ fontCache: "none" });
  const doc = mathjax.document("", { InputJax: tex, OutputJax: svg });
  engine = {
    convert: (source, display) => adaptor.innerHTML(doc.convert(source, { display, em: 16, ex: 8, containerWidth: 1280 })),
  };
  return engine;
}

const cache = new Map<string, MathSvg | null>();

/** Whether MathJax has been loaded yet (the benchmark times the first formula apart). */
export function mathLoaded(): boolean {
  return engine !== null;
}

const num = (re: RegExp, s: string) => {
  const m = re.exec(s);
  return m ? Number.parseFloat(m[1]) : Number.NaN;
};

/** MathJax's SVG as what the app draws: sizes in em, the data attributes gone. */
export function svgFromMathJax(out: string): MathSvg | null {
  const open = /^<svg[^>]*>/.exec(out)?.[0];
  if (!open) return null;
  const viewBox = /viewBox="([^"]+)"/.exec(open)?.[1]?.split(/\s+/).map(Number);
  if (!viewBox || viewBox.length !== 4 || viewBox.some((v) => !Number.isFinite(v))) return null;
  const widthEx = num(/width="([-\d.]+)ex"/, open);
  const valignEx = num(/vertical-align:\s*([-\d.]+)ex/, open);
  // The viewBox is in thousandths of an em; MathJax's ex is a fixed share of it.
  const width = viewBox[2] / 1000;
  const height = viewBox[3] / 1000;
  const emPerEx = Number.isFinite(widthEx) && widthEx > 0 ? width / widthEx : 0.442;
  const depth = Number.isFinite(valignEx) ? -valignEx * emPerEx : 0;
  const xml = out
    .replace(/\s(?:data-mml-node|data-c|data-mjx-texclass|data-mjx-variant|data-latex)="[^"]*"/g, "")
    .replace(/^<svg[^>]*>/, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox.join(" ")}">`);
  return { xml, width, height, depth };
}

const keyOf = (source: string, display: boolean) => `${display ? "D" : "I"}${source}`;

/** The formula as SVG, or null where it can't be drawn (the TeX is shown instead). Converts at once: a screen uses whenMathReady. */
export function texToSvg(tex: string, display: boolean): MathSvg | null {
  const source = tex.trim();
  if (!source || source.length > MATH_MAX_CHARS) return null;
  const key = keyOf(source, display);
  if (cache.has(key)) {
    const hit = cache.get(key) ?? null;
    cache.delete(key);
    cache.set(key, hit);
    return hit;
  }
  let made: MathSvg | null = null;
  try {
    made = svgFromMathJax(load().convert(source, display));
  } catch {
    made = null;
  }
  cache.set(key, made);
  if (cache.size > MATH_CACHE_SIZE) cache.delete(cache.keys().next().value as string);
  return made;
}

/** The formula if converted already: its SVG, null if it can't be drawn, undefined if not converted yet. */
export function peekMath(tex: string, display: boolean): MathSvg | null | undefined {
  const source = tex.trim();
  if (!source || source.length > MATH_MAX_CHARS) return null;
  const key = keyOf(source, display);
  return cache.has(key) ? (cache.get(key) ?? null) : undefined;
}

const waiting = new Map<string, Set<() => void>>();

/** Converts the formula between frames (lib/render/slices.ts), then calls `notify`; returns a way to stop waiting. */
export function whenMathReady(tex: string, display: boolean, notify: () => void): () => void {
  const key = keyOf(tex.trim(), display);
  let notes = waiting.get(key);
  if (!notes) {
    const made = new Set<() => void>();
    notes = made;
    waiting.set(key, made);
    inSlices(() => {
      if (waiting.get(key) === made) {
        waiting.delete(key);
        if (made.size) texToSvg(tex, display);
        made.forEach((fn) => fn());
      }
      return true;
    });
  }
  notes.add(notify);
  const mine = notes;
  return () => {
    mine.delete(notify);
  };
}

/** Forgets the formulas kept (sign-out: they are the person's text). */
export function forgetMath(): void {
  cache.clear();
  waiting.clear();
}
