// The mind map as it is expanded now, as a standalone SVG (the web's
// mindmap-export.ts, less the page font it embeds: the phone's picture names
// the system font and the usual fallbacks). The PNG is made from the screen
// (react-native-view-shot), not from this SVG.
import { CHEVRON_SIZE, chevronCentre, connectorPath, FONT_SIZE, type Layout, LINE_HEIGHT, PAD_X, PAD_Y, ROOT_FONT_SIZE } from "./layout";
import { type MindMapPalette, pillColours } from "./theme";

const MARGIN = 32;
const FALLBACK_FONTS = 'Roboto, "Helvetica Neue", Arial, sans-serif';

function escapeXml(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

/**
 * Expanded nodes get no chevron button (the picture isn't interactive) and a
 * collapsed one keeps a small › so it's clear the branch continues.
 */
export function mindMapSvg(layout: Layout, palette: MindMapPalette, fontFamily = "-apple-system, system-ui"): string {
  const { bounds } = layout;
  const width = Math.ceil(bounds.width + MARGIN * 2);
  const height = Math.ceil(bounds.height + MARGIN * 2);
  const dx = MARGIN - bounds.x;
  const dy = MARGIN - bounds.y;
  const parts: string[] = [];

  for (const placed of layout.nodes) {
    if (!placed.parentId) continue;
    const parent = layout.byId.get(placed.parentId);
    if (!parent) continue;
    parts.push(`<path d="${connectorPath(parent, placed)}" fill="none" stroke="${palette.connector}" stroke-width="1.5"/>`);
  }
  for (const placed of layout.nodes) {
    const colours = pillColours(palette, placed.node.depth);
    const root = placed.node.depth === 0;
    const size = root ? ROOT_FONT_SIZE : FONT_SIZE;
    parts.push(`<rect x="${placed.x}" y="${placed.y}" width="${placed.width}" height="${placed.height}" rx="${Math.min(18, placed.height / 2)}" fill="${colours.fill}" stroke="${colours.stroke}"/>`);
    placed.lines.forEach((line, index) => {
      const baseline = placed.y + PAD_Y + index * LINE_HEIGHT + LINE_HEIGHT / 2;
      parts.push(`<text x="${placed.x + PAD_X}" y="${baseline}" dominant-baseline="central" font-size="${size}" font-weight="${root ? 600 : 500}" fill="${colours.text}">${escapeXml(line)}</text>`);
    });
    if (placed.node.children.length > 0 && placed.expanded) {
      // The connectors leave from the on-screen button's right edge; with no button in the picture
      // this stub joins them to the pill. Stopped at the button's centre it left half a button's gap.
      const centre = chevronCentre(placed);
      parts.push(`<line x1="${placed.x + placed.width}" y1="${centre.y}" x2="${centre.x + CHEVRON_SIZE / 2}" y2="${centre.y}" stroke="${palette.connector}" stroke-width="1.5"/>`);
    }
    if (placed.node.children.length > 0 && !placed.expanded) {
      const centre = chevronCentre(placed);
      const arm = 3.5;
      const points = `${centre.x - arm / 2},${centre.y - arm} ${centre.x + arm / 2},${centre.y} ${centre.x - arm / 2},${centre.y + arm}`;
      parts.push(
        `<circle cx="${centre.x}" cy="${centre.y}" r="${CHEVRON_SIZE / 2}" fill="${palette.chevronFill}" stroke="${palette.chevronStroke}"/>`,
        `<polyline points="${points}" fill="none" stroke="${palette.chevronIcon}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>`,
      );
    }
  }

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="${escapeXml(`${fontFamily}, ${FALLBACK_FONTS}`)}">`,
    `<rect width="100%" height="100%" fill="${palette.background}"/>`,
    `<g transform="translate(${dx} ${dy})">`,
    ...parts,
    "</g></svg>",
  ].join("");
}

export function downloadName(title: string | null | undefined, extension: "png" | "svg"): string {
  const base =
    (title ?? "")
      .replace(/[\\/:*?"<>|]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 80) || "mind-map";
  return `${base}.${extension}`;
}
