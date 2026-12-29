// The mind map (plan §2.5): the web's NotebookLM-style map natively, with
// the web's own layout (lib/studio/mindmap/layout.ts): the centre on the
// left, branches flowing right with curved connectors (react-native-svg),
// a chevron on every topic with children, the centre and its first level
// open at first. One finger pans, two pinch; a topic tapped asks the chat
// about it; the chevron opens or closes the branch and the view follows it.
// Expand all, zoom, fit, and Download as PNG (the screen, react-native-
// view-shot) or SVG (the whole map). "Show as list" is the same map as a
// nested list, for screen readers and small screens.
import { useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, type LayoutChangeEvent, Platform, Pressable, ScrollView, View } from "react-native";
import Svg, { Path } from "react-native-svg";

import { fs } from "../../../lib/files/fs";
import { shareFileAt } from "../../../lib/files/open";
import { mindMapAskMessage } from "../../../lib/studio/explain";
import { WORDS } from "../../../lib/studio/labels";
import type { ArtifactManifest } from "../../../lib/studio/manifest";
import { CHEVRON_GAP, CHEVRON_SIZE, connectorPath, FONT_SIZE, fitAll, fitWidth, type Layout, LINE_HEIGHT, layoutTree, measureTree, PAD_X, revealBranch, ROOT_FONT_SIZE, shiftLayout, type View as MapView } from "../../../lib/studio/mindmap/layout";
import { textMeasurer } from "../../../lib/studio/mindmap/measure";
import { downloadName, mindMapSvg } from "../../../lib/studio/mindmap/svg";
import { paletteFor, pillColours } from "../../../lib/studio/mindmap/theme";
import { allExpandable, hasCollapsed, initiallyExpanded, type MindMapNode, parseMindMap, toggled } from "../../../lib/studio/mindmap/tree";
import { feel } from "../../../ui/haptics";
import { Icon } from "../../../ui/Icon";
import { IconButton } from "../../../ui/IconButton";
import { PanZoom, type PanZoomHandle } from "../../../ui/PanZoom";
import { Text } from "../../../ui/Text";
import { makeStyles, useTheme } from "../../../ui/theme/ThemeProvider";
import { gutter, radius, space, TOUCH } from "../../../ui/theme/tokens";
import { useToast } from "../../../ui/Toast";
import { recentred } from "../../../ui/usePictureFit";

type MapState = { expanded: Set<string>; layout: Layout };

export function MindMapViewer({ manifest, onExplain, canvasRef, onCapture }: { manifest: ArtifactManifest; onExplain: ((message: string) => void) | null; canvasRef?: React.RefObject<View | null>; onCapture?: () => Promise<string | null> }) {
  const st = useStyles();
  const { scheme } = useTheme();
  const toast = useToast();
  const palette = paletteFor(scheme === "dark");
  const tree = useMemo(() => parseMindMap(manifest.markdown_representation, manifest.title), [manifest.markdown_representation, manifest.title]);
  const [reduceMotion, setReduceMotion] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion).catch(() => {});
  }, []);
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const [state, setState] = useState<MapState | null>(null);
  const [view, setView] = useState<MapView>({ x: 0, y: 0, k: 1 });
  const [asList, setAsList] = useState(false);
  const zoom = useRef<PanZoomHandle>(null);
  const boxes = useMemo(() => (tree ? measureTree(tree, textMeasurer()) : null), [tree]);

  // Open with the centre and its first level, fitted to the width, once per map.
  const openedFor = useRef<MindMapNode | null>(null);
  useEffect(() => {
    if (!tree || !boxes || viewport.width === 0 || openedFor.current === tree) return;
    openedFor.current = tree;
    const expanded = initiallyExpanded(tree);
    const layout = layoutTree(tree, boxes, expanded);
    setState({ expanded, layout });
    const first = fitWidth(layout.bounds, viewport);
    setView(first);
    zoom.current?.setView(first, false);
  }, [tree, boxes, viewport]);

  // Another width (a folding phone opened or closed): what was in the middle of the map stays there.
  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setViewport({ width, height });
    if (!viewport.width || (width === viewport.width && height === viewport.height)) return;
    const next = recentred(view, viewport, { width, height });
    setView(next);
    zoom.current?.setView(next, false);
  };

  if (!tree) {
    return (
      <Text tone="danger" style={{ padding: gutter }} testID="mindmap-error">
        {WORDS.mind_map_unviewable}
      </Text>
    );
  }

  /** Re-lay out with `next` open, keeping `anchorId` where it is on screen, then bring the branch into view. */
  const applyExpanded = (next: (expanded: Set<string>) => Set<string>, anchorId: string) => {
    if (!boxes) return;
    setState((current) => {
      if (!current) return current;
      const expanded = next(current.expanded);
      const raw = layoutTree(tree, boxes, expanded);
      const before = current.layout.byId.get(anchorId);
      const after = raw.byId.get(anchorId);
      const layout = before && after ? shiftLayout(raw, before.x - after.x, before.y - after.y) : raw;
      const moved = revealBranch(view, layout, anchorId, expanded.has(anchorId), viewport);
      if (moved !== view) {
        setView(moved);
        zoom.current?.setView(moved, !reduceMotion);
      }
      return { expanded, layout };
    });
  };
  const onLabel = (node: MindMapNode) => {
    feel("choice");
    if (onExplain) {
      onExplain(mindMapAskMessage(node.label, node.depth === 0 ? null : tree.label));
      return;
    }
    if (node.children.length > 0) applyExpanded((open) => toggled(open, node.id), node.id);
  };
  const onChevron = (node: MindMapNode) => {
    feel("choice");
    applyExpanded((open) => toggled(open, node.id), node.id);
  };
  const canExpandMore = state ? hasCollapsed(tree, state.expanded) : true;
  const toggleAll = () => applyExpanded(() => (canExpandMore ? allExpandable(tree) : new Set<string>()), tree.id);
  const fit = () => {
    if (!state) return;
    const next = fitAll(state.layout.bounds, viewport);
    setView(next);
    zoom.current?.setView(next, !reduceMotion);
  };

  const download = async (kind: "png" | "svg") => {
    if (!state) return;
    try {
      const system = fs();
      if (!system) throw new Error("Not available in the browser.");
      if (kind === "svg") {
        const dir = system.join(system.cache(), "outputs", `mindmap-${manifest.artifact_id}`) + "/";
        system.mkdir(dir);
        const uri = system.join(dir, downloadName(manifest.title, "svg"));
        system.writeText(uri, mindMapSvg(state.layout, palette));
        await shareFileAt(uri, { mime: "image/svg+xml", name: manifest.title });
      } else {
        const uri = await onCapture?.();
        if (!uri) throw new Error("no picture");
        await shareFileAt(uri, { mime: "image/png", name: manifest.title });
      }
    } catch {
      toast(WORDS.mind_map_download_failed, { error: true });
    }
  };

  if (asList) {
    return (
      <View style={st.fill} testID="viewer-mindmap-list">
        <ScrollView contentContainerStyle={{ padding: gutter, paddingBottom: space[8] }}>
          <OutlineNode node={tree} onAsk={onExplain ? (n) => onExplain(mindMapAskMessage(n.label, n.depth === 0 ? null : tree.label)) : undefined} />
        </ScrollView>
        <Toolbar canExpandMore={canExpandMore} onToggleAll={toggleAll} onZoomIn={() => zoom.current?.zoomBy(1.25)} onZoomOut={() => zoom.current?.zoomBy(0.8)} onFit={fit} onDownload={download} asList onAsList={() => setAsList(false)} />
      </View>
    );
  }

  return (
    <View style={st.fill} testID="viewer-mindmap">
      <View ref={canvasRef} collapsable={false} style={st.fill}>
        <PanZoom ref={zoom} initial={view} onViewChange={setView} onLayout={onLayout} backgroundColor={palette.background} reducedMotion={reduceMotion} testID="mindmap-canvas">
          {state ? <Pills layout={state.layout} palette={palette} askable={!!onExplain} onLabel={onLabel} onChevron={onChevron} /> : null}
        </PanZoom>
      </View>
      <Toolbar canExpandMore={canExpandMore} onToggleAll={toggleAll} onZoomIn={() => zoom.current?.zoomBy(1.25)} onZoomOut={() => zoom.current?.zoomBy(0.8)} onFit={fit} onDownload={download} asList={false} onAsList={() => setAsList(true)} />
      {/* The whole hierarchy for a screen reader, whatever is open on the canvas. */}
      <View style={st.hidden} accessibilityElementsHidden={false} importantForAccessibility="yes">
        <Text accessibilityRole="header" style={st.hiddenText}>
          {WORDS.mind_map}
        </Text>
        <OutlineNode node={tree} compact />
      </View>
    </View>
  );
}

function Pills({ layout, palette, askable, onLabel, onChevron }: { layout: Layout; palette: ReturnType<typeof paletteFor>; askable: boolean; onLabel: (n: MindMapNode) => void; onChevron: (n: MindMapNode) => void }) {
  const { bounds } = layout;
  const width = Math.max(1, Math.ceil(bounds.x + bounds.width + CHEVRON_SIZE));
  const height = Math.max(1, Math.ceil(bounds.y + bounds.height + CHEVRON_SIZE));
  const minX = Math.min(0, bounds.x);
  const minY = Math.min(0, bounds.y);
  return (
    <View style={{ width: width - minX, height: height - minY }} testID="mindmap-pills">
      <Svg width={width - minX} height={height - minY} viewBox={`${minX} ${minY} ${width - minX} ${height - minY}`} style={{ position: "absolute", left: 0, top: 0 }} pointerEvents="none">
        {layout.nodes.map((placed) => {
          const parent = placed.parentId ? layout.byId.get(placed.parentId) : undefined;
          if (!parent) return null;
          return <Path key={placed.node.id} d={connectorPath(parent, placed)} fill="none" stroke={palette.connector} strokeWidth={1.5} />;
        })}
      </Svg>
      {layout.nodes.map((placed) => {
        const { node } = placed;
        const colours = pillColours(palette, node.depth);
        const root = node.depth === 0;
        return (
          <View key={node.id} style={{ position: "absolute", left: placed.x - minX, top: placed.y - minY, width: placed.width, height: placed.height }} testID={`mindmap-node-${node.id}`}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={askable ? WORDS.mind_map_ask_about(node.label) : node.label}
              onPress={() => onLabel(node)}
              style={{ flex: 1, justifyContent: "center", paddingHorizontal: PAD_X, backgroundColor: colours.fill, borderColor: colours.stroke, borderWidth: 1, borderRadius: Math.min(18, placed.height / 2) }}
              testID={`mindmap-label-${node.id}`}
            >
              {placed.lines.map((line, i) => (
                <Text key={i} numberOfLines={1} style={{ color: colours.text, fontSize: root ? ROOT_FONT_SIZE : FONT_SIZE, lineHeight: LINE_HEIGHT, fontWeight: root ? "600" : "500" }} maxFontSizeMultiplier={1}>
                  {line}
                </Text>
              ))}
            </Pressable>
            {node.children.length > 0 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={placed.expanded ? WORDS.mind_map_collapse_node(node.label) : WORDS.mind_map_expand_node(node.label)}
                accessibilityState={{ expanded: placed.expanded }}
                aria-expanded={placed.expanded}
                onPress={() => onChevron(node)}
                hitSlop={10}
                style={{ position: "absolute", left: placed.width + CHEVRON_GAP, top: (placed.height - CHEVRON_SIZE) / 2, width: CHEVRON_SIZE, height: CHEVRON_SIZE, borderRadius: CHEVRON_SIZE / 2, backgroundColor: palette.chevronFill, borderColor: palette.chevronStroke, borderWidth: 1, alignItems: "center", justifyContent: "center" }}
                testID={`mindmap-chevron-${node.id}`}
              >
                <Icon name={placed.expanded ? "back" : "forward"} size={14} color={palette.chevronIcon} />
              </Pressable>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

function Toolbar({ canExpandMore, onToggleAll, onZoomIn, onZoomOut, onFit, onDownload, asList, onAsList }: { canExpandMore: boolean; onToggleAll: () => void; onZoomIn: () => void; onZoomOut: () => void; onFit: () => void; onDownload: (kind: "png" | "svg") => void; asList: boolean; onAsList: () => void }) {
  const st = useStyles();
  const [menu, setMenu] = useState(false);
  return (
    <View style={st.toolbar} accessibilityRole="toolbar" accessibilityLabel={WORDS.mind_map_controls} testID="mindmap-toolbar">
      {!asList ? (
        <>
          <IconButton icon={canExpandMore ? "expandAll" : "collapseAll"} label={canExpandMore ? WORDS.mind_map_expand_all : WORDS.mind_map_collapse_all} onPress={onToggleAll} testID="mindmap-toggle-all" />
          <IconButton icon="zoomIn" label={WORDS.mind_map_zoom_in} onPress={onZoomIn} testID="mindmap-zoom-in" />
          <IconButton icon="zoomOut" label={WORDS.mind_map_zoom_out} onPress={onZoomOut} testID="mindmap-zoom-out" />
          <IconButton icon="fit" label={WORDS.mind_map_fit} onPress={onFit} testID="mindmap-fit" />
        </>
      ) : null}
      {Platform.OS !== "web" ? <IconButton icon="download" label={WORDS.mind_map_download} onPress={() => setMenu((m) => !m)} selected={menu} testID="mindmap-download" /> : null}
      <IconButton icon={asList ? "mindmap" : "list"} label={asList ? "Show as map" : "Show as list"} onPress={onAsList} testID="mindmap-as-list" />
      {menu ? (
        <View style={st.menu} accessibilityRole="menu" accessibilityLabel={WORDS.mind_map_download}>
          <Pressable accessibilityRole="menuitem" accessibilityLabel={WORDS.mind_map_download_png} onPress={() => { setMenu(false); onDownload("png"); }} style={st.menuItem} testID="mindmap-download-png">
            <Text variant="small">{WORDS.mind_map_download_png}</Text>
          </Pressable>
          <Pressable accessibilityRole="menuitem" accessibilityLabel={WORDS.mind_map_download_svg} onPress={() => { setMenu(false); onDownload("svg"); }} style={st.menuItem} testID="mindmap-download-svg">
            <Text variant="small">{WORDS.mind_map_download_svg}</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

/** The map as a nested list: every topic reachable, the branches collapsible. */
function OutlineNode({ node, onAsk, compact }: { node: MindMapNode; onAsk?: (n: MindMapNode) => void; compact?: boolean }) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(node.depth < 2);
  const branch = node.children.length > 0;
  return (
    <View style={{ marginLeft: node.depth === 0 ? 0 : 16, gap: 4 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: space[1], minHeight: compact ? 0 : TOUCH - 8 }}>
        {branch && !compact ? (
          <IconButton icon={open ? "chevronDown" : "forward"} label={open ? WORDS.mind_map_collapse_node(node.label) : WORDS.mind_map_expand_node(node.label)} size={16} onPress={() => setOpen((o) => !o)} testID={`mindmap-outline-toggle-${node.id}`} />
        ) : (
          <View style={{ width: compact ? 0 : TOUCH }} />
        )}
        <Pressable accessibilityRole={onAsk ? "button" : "text"} accessibilityLabel={onAsk ? WORDS.mind_map_ask_about(node.label) : node.label} onPress={onAsk ? () => onAsk(node) : undefined} disabled={!onAsk} style={{ flex: 1, paddingVertical: 4 }} testID={`mindmap-outline-${node.id}`}>
          <Text variant={node.depth === 0 ? "subheading" : node.depth === 1 ? "label" : "small"} style={compact ? { fontSize: 1, height: 1, color: colors.bg } : undefined}>
            {node.label}
          </Text>
        </Pressable>
      </View>
      {(open || compact) && branch ? (
        <View style={{ borderLeftWidth: compact ? 0 : 1, borderLeftColor: colors.border, marginLeft: compact ? 0 : 20, paddingLeft: 4, gap: 4 }}>
          {node.children.map((child) => (
            <OutlineNode key={child.id} node={child} onAsk={onAsk} compact={compact} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1 },
  toolbar: { flexDirection: "row", justifyContent: "center", gap: space[1], padding: space[2], borderTopWidth: 1, borderTopColor: c.border, backgroundColor: c.bg },
  menu: { position: "absolute", bottom: TOUCH + 12, right: space[4], backgroundColor: c.card, borderWidth: 1, borderColor: c.border, borderRadius: radius.md, padding: space[1], minWidth: 180 },
  menuItem: { minHeight: TOUCH - 4, justifyContent: "center", paddingHorizontal: space[3], borderRadius: radius.sm },
  hidden: { position: "absolute", left: -10000, width: 1, height: 1, overflow: "hidden" },
  hiddenText: { fontSize: 1, height: 1 },
}));
