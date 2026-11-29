// A figure in an answer (the chat's draw_figure tool): the server's
// figures-go draws the chart or diagram from the model's spec, and the tool
// card carries two finished, sanitised SVG documents of it, one for a light
// screen and one for a dark one, each with its own background. The phone
// never draws a figure from a spec and never edits the SVG; it only checks the
// card and shows the document that matches the theme.
//
// Why a WebView and not react-native-svg or expo-image: react-native-svg
// draws only part of SVG and draws text differently on iOS and Android
// (figures-go's own warning),
// and expo-image on iOS draws SVG through Core SVG, which leaves out <text>,
// so a chart would lose its labels. A browser engine draws the document as
// the website does. The page holds the SVG as an <img> from a data URL:
// an image document can run no script and load nothing, which adds a second
// lock to the server's sanitising, and the WebView itself runs no JavaScript
// and goes nowhere (isFigureDocument).
//
// This file is the parsing and the page; features/chat/tools/FigureCard.tsx
// draws it.
import { z } from "zod";

import { isOwnDocument } from "../studio/report/navigation";

/** One SVG document: it must at least start as one (the server sends nothing else; a card that does not is malformed). */
const svgDocument = z.string().refine((svg) => /^\s*<svg[\s>]/i.test(svg), "an SVG document");

/**
 * The finished card, as soloclef_assistant answers a draw_figure call. `type`
 * stays an open string: a figure type this build has never heard of is still
 * an SVG to show. `width` and `height` are the figure's own size, read only
 * for its proportions.
 */
export const figureCardSchema = z.object({
  type: z.string(),
  title: z.string(),
  alt: z.string(),
  caption: z.string().optional(),
  width: z.number().positive().finite(),
  height: z.number().positive().finite(),
  svg: svgDocument,
  svg_dark: svgDocument,
});

export type FigureCard = z.infer<typeof figureCardSchema>;

// A finished tool call's result is one object for the life of the answer
// (turnBuilder.ts sets it once), so its reading is kept by that object: a
// long chat re-renders without parsing any card again.
const parsed = new WeakMap<object, FigureCard | null>();

/**
 * The card, or null for anything else: no result yet, a refusal
 * (`{error}`: the model was told why and tries again, so the person sees
 * nothing), or a malformed card. Never throws: a bad card shows nothing
 * rather than breaking the answer.
 */
export function parseFigureCard(result: unknown): FigureCard | null {
  if (typeof result !== "object" || result === null || Array.isArray(result)) return null;
  const kept = parsed.get(result);
  if (kept !== undefined) return kept;
  const reading = figureCardSchema.safeParse(result);
  const card = reading.success ? reading.data : null;
  parsed.set(result, card);
  return card;
}

/** The figure's height for a width: its own proportions, so the space it takes is known before it draws. */
export function figureAspect(card: Pick<FigureCard, "width" | "height">): number {
  return card.width / card.height;
}

/** The SVG as a data URL. Percent-encoded rather than base64: no btoa needed, and the en dashes and accents in labels survive. */
export function svgDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/** Text for an HTML attribute in double quotes. */
function attribute(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/**
 * The page the WebView loads: the SVG as an image filling the width, on a
 * transparent page so nothing flashes before it draws. The policy allows
 * images from data: only and inline style, nothing else; no script would run
 * anyway (the WebView's JavaScript is off). Fixed scale, no zoom: the card is
 * sized to the figure's proportions and never scrolls.
 */
export function figurePage(svg: string, alt: string): string {
  return [
    "<!doctype html><html><head><meta charset=\"utf-8\">",
    "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no\">",
    "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; img-src data:; style-src 'unsafe-inline'\">",
    "<style>html,body{margin:0;padding:0;background:transparent;overflow:hidden}img{display:block;width:100%;height:auto;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}</style>",
    `</head><body><img alt="${attribute(alt)}" src="${svgDataUrl(svg)}"></body></html>`,
  ].join("");
}

/** The figure's WebView loads its own page and nothing else: every other request (a link, a redirect, any scheme) is refused. */
export function isFigureDocument(request: { url: string }): boolean {
  return isOwnDocument(request.url ?? "");
}
