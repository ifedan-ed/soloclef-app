// A surface that pans with one finger and zooms with two (a mind map, an
// infographic): the drawing's own coordinates are kept in a View {x, y, k}
// the caller owns, so it can bring a branch into view or fit the whole
// picture itself. Gestures run on the UI thread (gesture-handler and
// Reanimated); the caller hears the view's rest position after each gesture.
// A tap on something inside still reaches it: the pan only takes over after
// a few points of movement.
import { forwardRef, useImperativeHandle, type ReactNode } from "react";
import { type LayoutChangeEvent, StyleSheet, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";

import { clampZoom, MAX_ZOOM, MIN_ZOOM, type View as ZoomView } from "../lib/studio/mindmap/layout";

/** A press moves more than 6 pt before it is a drag (a tap still reaches a pill). docs/limits.md, "Studio". */
export const DRAG_SLOP = 6;

export type PanZoomHandle = {
  /** Put the view somewhere: at once, or gliding there. */
  setView: (view: ZoomView, animated?: boolean) => void;
  /** Zoom by a factor round the middle of the viewport. */
  zoomBy: (factor: number) => void;
};

export const PanZoom = forwardRef<
  PanZoomHandle,
  {
    initial: ZoomView;
    onViewChange?: (view: ZoomView) => void;
    onLayout?: (e: LayoutChangeEvent) => void;
    backgroundColor?: string;
    children: ReactNode;
    testID?: string;
    /** Honour Reduce Motion: no gliding. */
    reducedMotion?: boolean;
  }
>(function PanZoom({ initial, onViewChange, onLayout, backgroundColor, children, testID, reducedMotion }, ref) {
  const x = useSharedValue(initial.x);
  const y = useSharedValue(initial.y);
  const k = useSharedValue(initial.k);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const startK = useSharedValue(1);
  const width = useSharedValue(0);
  const height = useSharedValue(0);

  const report = (view: ZoomView) => onViewChange?.(view);

  useImperativeHandle(ref, () => ({
    setView: (view, animated = !reducedMotion) => {
      const next = { ...view, k: clampZoom(view.k) };
      if (animated) {
        x.value = withTiming(next.x, { duration: 320 });
        y.value = withTiming(next.y, { duration: 320 });
        k.value = withTiming(next.k, { duration: 320 });
      } else {
        x.value = next.x;
        y.value = next.y;
        k.value = next.k;
      }
      report(next);
    },
    zoomBy: (factor) => {
      const at = { x: width.value / 2, y: height.value / 2 };
      const nextK = clampZoom(k.value * factor);
      const ratio = nextK / k.value;
      const next = { k: nextK, x: at.x - (at.x - x.value) * ratio, y: at.y - (at.y - y.value) * ratio };
      x.value = withTiming(next.x, { duration: 200 });
      y.value = withTiming(next.y, { duration: 200 });
      k.value = withTiming(next.k, { duration: 200 });
      report(next);
    },
  }));

  const pan = Gesture.Pan()
    .minDistance(DRAG_SLOP)
    .onStart(() => {
      startX.value = x.value;
      startY.value = y.value;
    })
    .onUpdate((e) => {
      x.value = startX.value + e.translationX;
      y.value = startY.value + e.translationY;
    })
    .onEnd(() => {
      runOnJS(report)({ x: x.value, y: y.value, k: k.value });
    });

  const pinch = Gesture.Pinch()
    .onStart(() => {
      startK.value = k.value;
      startX.value = x.value;
      startY.value = y.value;
    })
    .onUpdate((e) => {
      const nextK = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, startK.value * e.scale));
      const ratio = nextK / startK.value;
      k.value = nextK;
      x.value = e.focalX - (e.focalX - startX.value) * ratio;
      y.value = e.focalY - (e.focalY - startY.value) * ratio;
    })
    .onEnd(() => {
      runOnJS(report)({ x: x.value, y: y.value, k: k.value });
    });

  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }, { translateY: y.value }, { scale: k.value }] }));

  return (
    <GestureDetector gesture={Gesture.Simultaneous(pan, pinch)}>
      <View
        style={[st.frame, backgroundColor ? { backgroundColor } : null]}
        testID={testID}
        onLayout={(e) => {
          width.value = e.nativeEvent.layout.width;
          height.value = e.nativeEvent.layout.height;
          onLayout?.(e);
        }}
      >
        <Animated.View style={[st.content, style]}>{children}</Animated.View>
      </View>
    </GestureDetector>
  );
});

const st = StyleSheet.create({
  frame: { flex: 1, overflow: "hidden" },
  content: { position: "absolute", left: 0, top: 0, transformOrigin: "0 0" },
});
