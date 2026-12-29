// A ScrollView for long text that stays at what is being read when its width
// changes (a folding phone opened or closed, a phone turned on its side):
// the lines break elsewhere, so the same distance from the top would be
// another part of the text. It goes to the same share of the text's height
// instead, and again while the text settles (pictures, tables), until it is
// touched.
import { useRef, type Ref } from "react";
import { ScrollView, type ScrollViewProps } from "react-native";

export function ReadingScroll({ ref, onScroll, onTouchStart, onContentSizeChange, ...props }: ScrollViewProps & { ref?: Ref<ScrollView> }) {
  const own = useRef<ScrollView | null>(null);
  const at = useRef({ width: 0, share: 0, settling: false });
  return (
    <ScrollView
      scrollEventThrottle={64}
      {...props}
      ref={(node) => {
        own.current = node;
        if (typeof ref === "function") ref(node);
        else if (ref) ref.current = node;
      }}
      onScroll={(e) => {
        const { contentOffset, contentSize } = e.nativeEvent;
        // At another width it is the system holding the old distance to the new text's end, not a move of the reader's.
        if (!at.current.settling && Math.abs(contentSize.width - at.current.width) < 1) at.current.share = contentOffset.y / contentSize.height;
        onScroll?.(e);
      }}
      onTouchStart={(e) => {
        at.current.settling = false;
        onTouchStart?.(e);
      }}
      onContentSizeChange={(width, height) => {
        if (at.current.width && Math.abs(width - at.current.width) >= 1) at.current.settling = at.current.share > 0;
        at.current.width = width;
        if (at.current.settling) own.current?.scrollTo({ y: at.current.share * height, animated: false });
        onContentSizeChange?.(width, height);
      }}
    />
  );
}
