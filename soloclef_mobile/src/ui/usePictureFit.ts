// A picture in a PanZoom (an infographic, a picture full screen): it opens
// whole, and a new viewport (a folding phone opened or closed) shows it whole
// again, unless it was moved or zoomed: then the part in the middle stays in
// the middle, at the same size.
import { useEffect, useRef, useState } from "react";
import type { LayoutChangeEvent } from "react-native";

import { clampZoom, type View as ZoomView } from "../lib/studio/mindmap/layout";
import type { PanZoomHandle } from "./PanZoom";

type Size = { width: number; height: number };

/** The same view after the viewport changed from `before` to `after`: what was in the middle still is. */
export function recentred(view: ZoomView, before: Size, after: Size): ZoomView {
  return { ...view, x: view.x + (after.width - before.width) / 2, y: view.y + (after.height - before.height) / 2 };
}

function wholeIn(size: Size | null, viewport: Size): ZoomView {
  if (!size || !viewport.width) return { x: 0, y: 0, k: 1 };
  const k = clampZoom(Math.min(viewport.width / size.width, viewport.height / size.height));
  return { x: (viewport.width - size.width * k) / 2, y: (viewport.height - size.height * k) / 2, k };
}

export function usePictureFit() {
  const [size, setSize] = useState<Size | null>(null);
  const [viewport, setViewport] = useState<Size>({ width: 0, height: 0 });
  const zoom = useRef<PanZoomHandle>(null);
  const fitted = wholeIn(size, viewport);
  const view = useRef<ZoomView>(fitted);
  const last = useRef<{ size: Size | null; viewport: Size; fitted: ZoomView }>({ size: null, viewport, fitted });
  useEffect(() => {
    if (!size || !viewport.width) return;
    const was = last.current;
    last.current = { size, viewport, fitted };
    const untouched = was.size !== size || (view.current.x === was.fitted.x && view.current.y === was.fitted.y && view.current.k === was.fitted.k);
    zoom.current?.setView(untouched ? fitted : recentred(view.current, was.viewport, viewport), false);
    // Only a new picture or a new viewport moves it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size, viewport.width, viewport.height]);
  return {
    size,
    setSize,
    viewport,
    fitted,
    zoom,
    onLayout: (e: LayoutChangeEvent) => setViewport({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height }),
    onViewChange: (next: ZoomView) => {
      view.current = next;
    },
  };
}
