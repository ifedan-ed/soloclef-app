// The browser build's diagram (react-native-webview has no web version):
// Mermaid run in the page itself, as the website runs it, and its SVG shown as
// an <img> from a data URL, which a browser draws as the phone's WebView does
// and which runs nothing. Mermaid's bundle is the app's own copy, put in the
// page once as a <script> (lib/render/mermaid/mermaidScript.ts). Mermaid's
// settings are global, so one diagram is drawn at a time. For the browser
// tests and screenshots.
import { memo, useEffect, useState } from "react";

import { svgDataUrl } from "../../lib/chat/figures";
import { type Drawn, mermaidSettings, type MermaidTheme, svgSize } from "../../lib/render/mermaid/mermaid";
import { mermaidScript } from "../../lib/render/mermaid/mermaidScript";
import type { MermaidFrameProps } from "./MermaidFrame";

type MermaidApi = {
  initialize: (settings: object) => void;
  parse: (source: string) => Promise<{ diagramType?: string } | false>;
  render: (id: string, source: string) => Promise<{ svg: string }>;
};

let loaded: MermaidApi | null = null;
function mermaid(): MermaidApi {
  if (!loaded) {
    const tag = document.createElement("script");
    tag.textContent = mermaidScript();
    document.head.appendChild(tag);
    loaded = (globalThis as unknown as { mermaid: MermaidApi }).mermaid;
  }
  return loaded;
}

let queue: Promise<unknown> = Promise.resolve();
let renders = 0;

/** One diagram drawn, after any drawing already under way: its SVG, size and kind; rejects when Mermaid can't read it. */
function draw(source: string, theme: MermaidTheme): Promise<Drawn & { svg: string }> {
  const next = queue.then(async () => {
    const m = mermaid();
    m.initialize(mermaidSettings(theme));
    const parsed = await m.parse(source);
    const { svg } = await m.render(`mermaid-diagram-${++renders}`, source);
    const size = svgSize(svg);
    if (!size) throw new Error("Mermaid drew no viewBox");
    return { svg, ...size, kind: (parsed && parsed.diagramType) || "" };
  });
  queue = next.catch(() => undefined);
  return next;
}

export const MermaidFrame = memo(function MermaidFrame({ source, theme, maxZoom = 1, onDrawn, onFailed }: MermaidFrameProps) {
  const [svg, setSvg] = useState<{ for: string; svg: string } | null>(null);
  const id = `${theme}\n${source}`;
  useEffect(() => {
    let current = true;
    draw(source, theme).then(
      (drawn) => {
        if (!current) return;
        setSvg({ for: id, svg: drawn.svg });
        onDrawn({ width: drawn.width, height: drawn.height, kind: drawn.kind });
      },
      () => current && onFailed(),
    );
    return () => {
      current = false;
    };
  }, [id, source, theme, onDrawn, onFailed]);
  if (!svg || svg.for !== id) return null;
  const fit = maxZoom > 1 ? { maxWidth: "100%", maxHeight: "100%", margin: "auto" } : { width: "100%", height: "100%" };
  return (
    <img
      src={svgDataUrl(svg.svg)}
      alt=""
      draggable={false}
      style={{ position: "absolute", inset: 0, display: "block", objectFit: "contain", pointerEvents: "none", ...fit }}
      data-testid="diagram-frame"
    />
  );
});
