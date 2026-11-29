// PedsHub Tools' conversation list (mobile/src/components/chat/MessageList.tsx):
// every row drawn in one ScrollView, each memoized; the question just sent
// goes to the top of the view with the room below it its turn's minimum
// height; it never follows the growing text; Jump to latest past
// JUMP_AFTER_PT; as the keyboard opens it scrolls by as much as it shrank;
// on a phone a drag puts the keyboard away (DRAG_DISMISS).
// The fallback the plan names if FlashList v2 does not pass spike S10, and
// the comparison in its measurements (the same props as MessageList.tsx).
import { useImperativeHandle, useRef, useState, type ReactElement } from "react";
import { ScrollView, View } from "react-native";

import { DRAG_DISMISS } from "../../../ui/KeyboardRoom";
import { JUMP_AFTER_PT, JumpToLatest } from "./JumpToLatest";
import type { ListItem, MessageListProps } from "./MessageList";
import type { ListMessage } from "./messages";
import { MessageRow } from "./MessageRow";

const plainRow = (m: ListItem) => <MessageRow message={m as ListMessage} />;

export function ScrollMessageList<M extends ListItem = ListMessage>({ ref, messages, renderMessage, pinnedId, onStartReached, testID = "messages" }: MessageListProps<M>) {
  const draw = renderMessage ?? (plainRow as (m: M) => ReactElement);
  const scroll = useRef<ScrollView>(null);
  const at = useRef({ offset: 0, height: 0, content: 0, turnY: -1, pinnedTo: "" });
  const pinPending = useRef(false);
  /** Opening: kept at the end while rows settle (formulas, diagrams, pictures), until the reader takes over or a question is sent. */
  const opening = useRef(true);
  const takeOver = () => {
    opening.current = false;
  };
  const [viewport, setViewport] = useState(0);
  const [jump, setJump] = useState(false);
  useImperativeHandle(ref, () => ({
    scrollToEnd: () => scroll.current?.scrollToEnd({ animated: true }),
    scrollToOffset: (y: number) => scroll.current?.scrollTo({ y, animated: false }),
  }), []);

  const pin = () => {
    if (!pinPending.current) return;
    const { turnY, content, height } = at.current;
    const target = Math.max(0, turnY - 12);
    // Only once the content reaches far enough for the question to be scrolled to the top: a scroll aimed
    // past the end of the content stops at the end, short of the question.
    if (turnY < 0 || content < target + height) return;
    pinPending.current = false;
    setTimeout(() => scroll.current?.scrollTo({ y: target, animated: true }), 16);
  };
  const update = () => {
    const { offset, height, content } = at.current;
    const far = content - (offset + height) > JUMP_AFTER_PT;
    if (far !== jump) setJump(far);
    if (offset < height * 0.5) onStartReached?.();
  };

  const start = pinnedId ? messages.findIndex((m) => m.id === pinnedId) : -1;
  const before = start >= 0 ? messages.slice(0, start) : messages;
  const turn = start >= 0 ? messages.slice(start) : [];
  return (
    <View style={{ flex: 1 }} testID={testID}>
      <ScrollView
        ref={scroll}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={DRAG_DISMISS}
        onScrollBeginDrag={takeOver}
        onTouchStart={takeOver}
        scrollEventThrottle={16}
        onScroll={(e) => { at.current.offset = e.nativeEvent.contentOffset.y; update(); }}
        onContentSizeChange={(_w, h) => {
          at.current.content = h;
          // It opens at the end, and stays there while its rows settle.
          if (opening.current && !pinnedId) scroll.current?.scrollToEnd({ animated: false });
          update();
          pin();
        }}
        onLayout={(e) => {
          const height = e.nativeEvent.layout.height;
          const shrank = at.current.height - height;
          at.current.height = height;
          setViewport(height);
          if (shrank > 0) setTimeout(() => scroll.current?.scrollTo({ y: at.current.offset + shrank, animated: false }), 80);
        }}
        contentContainerStyle={{ paddingBottom: 16 }}
        testID={`${testID}-scroll`}
      >
        {before.map((m) => <View key={m.id}>{draw(m)}</View>)}
        {start >= 0 ? (
          <View style={{ minHeight: Math.max(0, viewport - 24) }} onLayout={(e) => {
            at.current.turnY = e.nativeEvent.layout.y;
            if (at.current.pinnedTo !== pinnedId) { at.current.pinnedTo = pinnedId ?? ""; pinPending.current = true; pin(); }
          }}>
            {turn.map((m) => <View key={m.id}>{draw(m)}</View>)}
          </View>
        ) : null}
      </ScrollView>
      {jump ? <JumpToLatest onPress={() => scroll.current?.scrollToEnd({ animated: true })} /> : null}
    </View>
  );
}
