// Room for the keyboard (PedsHub Tools' components/KeyboardRoom.tsx): React
// Native's own KeyboardAvoidingView, behavior "padding", on the iPhone and on
// Android (which draws the app under the keyboard, edge to edge), so a
// screen's body, and a bar beneath it (the question box, a Save bar, the note
// toolbar), end at the keyboard's top edge while it is up. Nothing here
// measures the keyboard or the screen: the app once did (lib/keyboard, a room
// measured in the window), and on the iPhone simulator the chat's question box
// went to the top of the chat, squashed under the Sources | Chat | Studio
// switch (2026-10-10), the mistake PedsHub Tools had made and undone.
//
// How KeyboardAvoidingView works out the room: the keyboard's top edge, from
// React Native's keyboard events (in the window), against the room's own
// frame from onLayout, which is measured from the top of the room's PARENT.
// `offset` is how far that parent's top sits below the window's top. Every
// room in the app is put directly in a page's Screen (a SafeAreaView that
// starts at the window's top: its safe-area padding and a header above the
// room are already in the room's frame), so the offset is 0, and nothing
// hard-codes a height. Put anywhere lower, the room would come up short by
// that parent's distance from the top, and the keyboard would cover as much
// of the box. A negative offset lets that much of what the room holds go down
// behind the keyboard: the home indicator's padding under a sheet's panel or
// the note toolbar, which the keyboard covers (Sheet.tsx, MarkdownField.tsx).
//
// The browser build has no on-screen keyboard: react-native-web's
// KeyboardAvoidingView is a plain View. What the room does on a phone is
// checked on the iPhone simulator (.maestro/keyboard.yaml, the tour).
//
// The keyboard comes up only from a tap on a text box: no screen focuses one
// by itself (the question box, Research's box). It goes down before a sheet
// opens (features/sheets/catalog.ts, openSheet) and on a drag of a list or a
// page (keyboardDismissMode "on-drag" on a phone), so it can always be put
// away and the tab bar, hidden while it is up (tabBarHideOnKeyboard), reached.
import { useCallback, useRef, type ReactNode, type RefObject } from "react";
import {
  KeyboardAvoidingView, Platform, ScrollView, TextInput, View,
  type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewProps, type StyleProp, type ViewStyle,
} from "react-native";

/** On a phone a drag of a list or a page puts the keyboard away. Not in the
 * browser build, whose scroll view would do it on every scroll (a question
 * pinned on Send too). docs/limits.md, "Keyboard". */
export const DRAG_DISMISS: "none" | "on-drag" = Platform.OS === "web" ? "none" : "on-drag";

/** What it holds shrinks to the space above the keyboard. `offset`: how far
 * below the window's top the room's parent starts (0 for a room placed
 * directly in a Screen, as every one is); negative to let that much go behind
 * the keyboard (see the comment at the top). */
export function KeyboardRoom({ children, style, offset = 0 }: { children: ReactNode; style?: StyleProp<ViewStyle>; offset?: number }) {
  return <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={offset} style={[{ flex: 1 }, style]}>{children}</KeyboardAvoidingView>;
}

// Space kept between the field and the keyboard.
const CLEAR = 24;

/** Props for a ScrollView in a KeyboardRoom: when it shrinks for the
 * keyboard, the field being typed in is scrolled up into what is left.
 * `keep`: the part of the page around the field that should come up whole
 * with it (the sign-in form, so its Sign in button under the password box
 * stays above the keyboard: revealing the box alone left the button under
 * the keyboard on the iPhone simulator, 2026-11-12). Measured, never a height
 * written in; when that part is taller than the room left, the field alone
 * is revealed, as without it. */
export function useFieldInView(scroll: RefObject<ScrollView | null>, keep?: RefObject<View | null>) {
  const content = useRef<View>(null);
  const at = useRef({ offset: 0, height: 0 });
  // Always a ref (an empty one without `keep`), so the callback reads `.current` the same way either way.
  const unkept = useRef<View>(null);
  const kept = keep ?? unkept;
  const reveal = useCallback(() => {
    // react-native-web's TextInput.State has no currentlyFocusedInput (and the browser build no keyboard).
    const field = TextInput.State.currentlyFocusedInput?.();
    const inside = content.current;
    if (!field || !inside) return;
    // Scrolls so [top, bottom] (in the content's coordinates) sits in the room, CLEAR from its edges.
    const show = (top: number, bottom: number) => {
      const { offset, height } = at.current;
      if (bottom + CLEAR > offset + height) scroll.current?.scrollTo({ y: bottom + CLEAR - height, animated: true });
      else if (top < offset) scroll.current?.scrollTo({ y: Math.max(0, top - CLEAR), animated: true });
    };
    field.measureLayout(inside, (_x, y, _w, h) => {
      const group = kept.current;
      if (!group) return show(y, y + h);
      group.measureLayout(inside, (_gx, gy, _gw, gh) => {
        const top = Math.min(y, gy);
        const bottom = Math.max(y + h, gy + gh);
        // Together only when both fit; otherwise the field being typed in wins.
        if (bottom - top + 2 * CLEAR <= at.current.height) show(top, bottom);
        else show(y, y + h);
      }, () => show(y, y + h));
    }, () => {});
  }, [scroll, kept]);
  return {
    // React Native's types want the ref never empty; it is filled once the content is up.
    innerViewRef: content as RefObject<View>,
    scrollEventThrottle: 16,
    // A drag of the page puts the keyboard away (an iPhone's number pad has no key that closes it).
    keyboardDismissMode: DRAG_DISMISS,
    onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => { at.current.offset = e.nativeEvent.contentOffset.y; },
    onLayout: (e: LayoutChangeEvent) => {
      const height = e.nativeEvent.layout.height;
      const shrank = height < at.current.height;
      at.current.height = height;
      // After the smaller frame is on screen, so the scroll isn't held to the old one.
      if (shrank) setTimeout(reveal, 80);
    },
  };
}

/** A screen's scrolling body in a KeyboardRoom, with the field being typed in
 * kept in view (with `keepInView` around it), and a bar beneath it (`footer`)
 * that rides above the keyboard. Put it directly in the page's Screen (KeyboardRoom's offset 0). */
export function KeyboardScroll({ scrollRef, keepInView, footer, children, onScroll, onLayout, ...props }: ScrollViewProps & {
  scrollRef?: RefObject<ScrollView | null>;
  /** A part of the page brought up whole with the field being typed in (useFieldInView's `keep`): a form and its submit button. */
  keepInView?: RefObject<View | null>;
  footer?: ReactNode;
}) {
  const own = useRef<ScrollView>(null);
  const scroll = scrollRef ?? own;
  const fieldInView = useFieldInView(scroll, keepInView);
  return (
    <KeyboardRoom>
      <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" {...props} {...fieldInView}
        onScroll={(e) => { fieldInView.onScroll(e); onScroll?.(e); }}
        onLayout={(e) => { fieldInView.onLayout(e); onLayout?.(e); }}>
        {children}
      </ScrollView>
      {footer}
    </KeyboardRoom>
  );
}
