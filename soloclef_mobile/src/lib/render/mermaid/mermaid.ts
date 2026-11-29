// Mermaid in the app (an answer's or a note's ```mermaid block): drawn on
// the phone by Mermaid itself, as the website draws it
// (soloclef_web/components/assistant-ui/mermaid-diagram.tsx): the same
// settings, Mermaid's own parse and render, the SVG shown as an image from a
// data URL, and the code when Mermaid can't read it. Nothing is sent to the
// server. Mermaid needs a browser's DOM, so a phone draws each diagram in a
// WebView of its own (ui/markdown/MermaidFrame.tsx, the page below) and the
// browser build in its own page (MermaidFrame.web.tsx).
//
// This file is what both share: the settings, the WebView's page and what it
// says back, the kind of diagram a screen reader hears, and which diagram
// Full screen opens.

export type MermaidTheme = "light" | "dark";

/**
 * Mermaid's settings, the website's: strict security (no script, no
 * clicks in labels), labels as SVG text rather than HTML (an image of the
 * SVG draws no HTML), and the website's two themes.
 */
export function mermaidSettings(theme: MermaidTheme) {
  return {
    startOnLoad: false,
    securityLevel: "strict",
    htmlLabels: false,
    theme: theme === "dark" ? "dark" : "default",
    flowchart: { htmlLabels: false },
    sequence: { useMaxWidth: true },
  } as const;
}

/** A drawn diagram: its own size (from the SVG's viewBox, for its proportions) and Mermaid's name for its kind. */
export type Drawn = { width: number; height: number; kind: string };

/** The size the SVG says it is: its viewBox (Mermaid always writes one); null when it has none to read. */
export function svgSize(svg: string): { width: number; height: number } | null {
  const box = /viewBox="\s*[-\d.e]+[\s,]+[-\d.e]+[\s,]+([\d.e]+)[\s,]+([\d.e]+)\s*"/i.exec(svg);
  if (!box) return null;
  const width = Number(box[1]);
  const height = Number(box[2]);
  return width > 0 && height > 0 && Number.isFinite(width) && Number.isFinite(height) ? { width, height } : null;
}

/** JSON put inside a <script>: `</script>` or `<!--` in a diagram's labels must not end the script, nor U+2028/9 break it. */
function scriptJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

/**
 * The page a phone's WebView draws one diagram on: Mermaid's own browser
 * bundle (`script`, run offline from the app), the diagram's source, and a
 * small script that renders it, shows the SVG as an <img> from a data URL (an
 * image document runs nothing and loads nothing: a second lock after
 * Mermaid's strict mode) and tells the app its size and kind, or that it
 * could not be drawn. The policy lets the page run only its own inline
 * script and show data: images; it can load nothing, from anywhere.
 * `maxZoom` above 1 (Full screen) lets the page be pinched up to it;
 * otherwise it never zooms and fills the width.
 */
export function mermaidPage({ script, source, theme, maxZoom = 1 }: { script: string; source: string; theme: MermaidTheme; maxZoom?: number }): string {
  const zoom = maxZoom > 1;
  const viewport = zoom ? `width=device-width,initial-scale=1,minimum-scale=1,maximum-scale=${maxZoom},user-scalable=yes` : "width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no";
  const layout = zoom
    ? "html,body{margin:0;height:100%;background:transparent}body{display:flex;align-items:center;justify-content:center}img{max-width:100%;max-height:100%}"
    : "html,body{margin:0;background:transparent;overflow:hidden}img{display:block;width:100%;height:auto}";
  return [
    "<!doctype html><html><head><meta charset=\"utf-8\">",
    `<meta name="viewport" content="${viewport}">`,
    "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:\">",
    `<style>${layout}img{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}</style>`,
    "</head><body><img id=\"d\" alt=\"\">",
    `<script>${script.replace(/<\/script/gi, "<\\/script")}</script>`,
    "<script>(async function () {",
    "var say = function (m) { window.ReactNativeWebView.postMessage(JSON.stringify(m)); };",
    `var source = ${scriptJson(source)};`,
    "try {",
    `mermaid.initialize(${scriptJson(mermaidSettings(theme))});`,
    "var parsed = await mermaid.parse(source);",
    "var drawn = await mermaid.render('mermaid-diagram', source);",
    "var box = /viewBox=\"\\s*[-\\d.e]+[\\s,]+[-\\d.e]+[\\s,]+([\\d.e]+)[\\s,]+([\\d.e]+)\\s*\"/i.exec(drawn.svg);",
    "var img = document.getElementById('d');",
    "img.onload = function () { say({ type: 'drawn', width: box ? Number(box[1]) : img.naturalWidth, height: box ? Number(box[2]) : img.naturalHeight, kind: (parsed && parsed.diagramType) || '' }); };",
    "img.onerror = function () { say({ type: 'failed' }); };",
    "img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(drawn.svg);",
    "} catch (e) { say({ type: 'failed' }); }",
    "})();</script></body></html>",
  ].join("");
}

/** What a diagram's page said, or null for anything else (nothing else is believed). */
export function readPageMessage(data: string): ({ type: "drawn" } & Drawn) | { type: "failed" } | null {
  let message: unknown;
  try {
    message = JSON.parse(data);
  } catch {
    return null;
  }
  if (typeof message !== "object" || message === null) return null;
  const m = message as Record<string, unknown>;
  if (m.type === "failed") return { type: "failed" };
  if (m.type !== "drawn") return null;
  const { width, height, kind } = m;
  if (typeof width !== "number" || typeof height !== "number" || !(width > 0) || !(height > 0)) return { type: "failed" };
  return { type: "drawn", width, height, kind: typeof kind === "string" ? kind : "" };
}

/** A short, stable name for a source (cyrb53: 53 bits, not cryptographic): Full screen's route names its diagram by it. */
export function sourceHash(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36) + ":" + text.length.toString(36);
}

/** What a screen reader says the diagram is, from Mermaid's own name for its kind. */
export function diagramKind(type: string): string {
  const t = type.toLowerCase();
  const names: [RegExp, string][] = [
    [/^flowchart|^graph/, "Flowchart"], [/^sequence/, "Sequence diagram"], [/^class/, "Class diagram"],
    [/^state/, "State diagram"], [/^er/, "Entity relationship diagram"], [/^gantt/, "Gantt chart"],
    [/^pie/, "Pie chart"], [/^mindmap/, "Mind map"], [/^timeline/, "Timeline"], [/^journey/, "User journey"],
    [/^gitgraph|^git/, "Git graph"], [/^quadrant/, "Quadrant chart"], [/^xychart/, "Chart"], [/^sankey/, "Sankey diagram"],
  ];
  return names.find(([re]) => re.test(t))?.[1] ?? "Diagram";
}

// The diagram Full screen shows: its route names it by its hash only (a
// route never carries the person's text), so the block puts the source here
// as it opens the route. One at a time; forgotten at sign-out (lib/render/forget.ts).
let opened: { key: string; source: string } | null = null;

/** Full screen is about to show `source`: its route's key. */
export function openDiagram(source: string): string {
  const key = sourceHash(source);
  opened = { key, source };
  return key;
}

/** The source Full screen was opened for, or null once it has gone (a restart, sign-out, another diagram). */
export function openedDiagram(key: string): string | null {
  return opened && opened.key === key ? opened.source : null;
}

export function forgetOpenedDiagram(): void {
  opened = null;
}
