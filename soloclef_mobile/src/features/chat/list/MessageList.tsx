// The conversation (plan §3.4, spike S10): FlashList v2, which draws only
// the rows near the screen and keeps the row under the reader where it is
// when rows above it change (its maintainVisibleContentPosition), so older
// messages can be added at the top (onStartReached; the caller loads 50 at a
// time) without the view jumping.
//
// - It opens at the end (startRenderingFromBottom), and stays at the end
//   while what it opened on is still settling (formulas, diagrams and
//   pictures arriving make rows taller after they first draw), until the
//   reader touches it or a question is sent.
// - It never follows a growing answer: the reader stays where they are, and
//   Jump to latest shows once the end is JUMP_AFTER_PT away.
// - On Send the question goes to the top of the view, with room below it
//   for the answer (as in PedsHub Tools): a spacer under the last row as tall
//   as the view less the turn so far, shrinking as the answer grows.
// - As the keyboard comes up and the list gets shorter, it scrolls by as
//   much, so what sat just above the question box stays in sight.
// - A new width (a folding phone opened or closed) breaks the lines
//   elsewhere: the message at the top stays there, at the same share of its
//   height, until the list is touched.
// - On a phone a drag of the conversation puts the keyboard away
//   (DRAG_DISMISS, "on-drag": the keyboard goes as the drag starts, never
//   following the finger, so the box comes straight down with it).
//
// The rows are drawn by the caller (`renderMessage`: the chat's MessageView;
// the bench's plain MessageRow by default), each keyed by its message's id so
// a recycled row never keeps another message's state.
//
// ScrollMessageList.tsx is PedsHub Tools' list (every row drawn, in a
// ScrollView), kept as the fallback the plan names and as the comparison in
// the spike's measurements.
import { FlashList, type FlashListRef, type ListRenderItemInfo } from "@shopify/flash-list";
import { useCallback, useEffect, useImperativeHandle, useRef, useState, type ReactElement, type Ref } from "react";
import { View, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";

import { DRAG_DISMISS } from "../../../ui/KeyboardRoom";
import { JUMP_AFTER_PT, JumpToLatest } from "./JumpToLatest";
import type { ListMessage } from "./messages";
import { MessageRow } from "./MessageRow";

export type MessageListHandle = { scrollToEnd: () => void; scrollToOffset: (y: number) => void };

/** What a list row needs of a message: its id (the key) and its role (the row's type, for recycling). */
export type ListItem = { id: string; role: string };

export type MessageListProps<M extends ListItem = ListMessage> = {
  ref?: Ref<MessageListHandle>;
  messages: readonly M[];
  /** Draws one message (default: the bench's plain row). */
  renderMessage?: (message: M) => ReactElement | null;
  /** The question just sent: it goes to the top of the view, with room below it for its answer. */
  pinnedId?: string | null;
  /** A new value: pin again (each question sent). Without it, a new pinned id pins; with it, the pinned question's id may change (the server's id replacing the phone's) without the view moving. */
  pinToken?: number;
  /** Near the top: the caller adds older messages. */
  onStartReached?: () => void;
  testID?: string;
};

const keyOf = (m: ListItem) => m.id;
const typeOf = (m: ListItem) => m.role;
const plainRow = (m: ListItem) => <MessageRow message={m as ListMessage} />;

/** How far below the top of the view a question sent comes to rest, in pt. */
const PIN_GAP = 12;

export function MessageList<M extends ListItem = ListMessage>({ ref, messages, renderMessage, pinnedId, pinToken, onStartReached, testID = "messages" }: MessageListProps<M>) {
  const list = useRef<FlashListRef<M>>(null);
  const at = useRef({ offset: 0, viewport: 0, content: 0 });
  const turn = useRef<{ ids: string[] }>({ ids: [] });
  /** Opening: kept at the end while rows settle, until the reader takes over or a question is sent. */
  const opening = useRef(true);
  const [room, setRoom] = useState(0);
  const [jump, setJump] = useState(false);
  /** The message at the top of the view and the share of it above the edge; `settling` once the width has changed. */
  const reading = useRef<{ width: number; index: number; share: number; settling: boolean }>({ width: 0, index: -1, share: 0, settling: false });
  const resize = useRef<{ height: number; offset: number; timer: ReturnType<typeof setTimeout> } | null>(null);
  const cancelResize = useCallback(() => {
    if (resize.current) clearTimeout(resize.current.timer);
    resize.current = null;
  }, []);
  useEffect(() => cancelResize, [cancelResize]);

  useImperativeHandle(ref, () => ({
    scrollToEnd: () => {
      cancelResize();
      list.current?.scrollToEnd({ animated: true });
    },
    scrollToOffset: (y: number) => {
      cancelResize();
      list.current?.scrollToOffset({ offset: y, animated: false });
    },
  }), [cancelResize]);

  // The turn's height is read from FlashList's own layout, and the room is fitted only once FlashList has
  // reported the content size that layout gives (onContentSizeChange, below). Fitted from each row's own
  // onLayout instead, the room shrank as soon as an answer grew, while FlashList's content still had the
  // answer's old height: for that moment the content ended short of where the question was being
  // scrolled to, and the browser stops a smooth scroll at the end of the content. On a busy machine the
  // moment was long enough for the question to stop 50 to 190 pt short of the top and stay there.
  const fitRoom = useCallback(() => {
    const ids = turn.current.ids;
    const rows = list.current?.props.data;
    if (!ids.length || !rows) return;
    const first = rows.findIndex((m) => m.id === ids[0]);
    if (first < 0) return;
    let used = 0;
    for (let index = first; index < rows.length; index += 1) used += list.current?.getLayout(index)?.height ?? 0;
    const next = Math.max(0, Math.round(at.current.viewport - used - PIN_GAP));
    setRoom((r) => (Math.abs(r - next) > 1 ? next : r));
  }, []);

  /** The question waiting to go to the top: once its row is laid out and the room below it is there. */
  const pinWanted = useRef<number>(-1);
  const pin = useCallback(() => {
    const index = pinWanted.current;
    if (index < 0) return;
    const layout = list.current?.getLayout(index);
    if (!layout) return;
    const target = Math.max(0, layout.y - PIN_GAP);
    // Only once the content reaches far enough below the question for it to be scrolled to the top: a
    // scroll aimed past the end of the content stops at the end, short of the question.
    if (at.current.content < target + at.current.viewport) return;
    pinWanted.current = -1;
    list.current?.scrollToOffset({ offset: target, animated: true });
  }, []);

  // A question just sent: the turn from it to the end gets the view, it at the top.
  const pinIndex = pinnedId ? messages.findIndex((m) => m.id === pinnedId) : -1;
  const turnIds = pinIndex >= 0 ? messages.slice(pinIndex).map((m) => m.id).join("\n") : "";
  useEffect(() => {
    turn.current.ids = turnIds ? turnIds.split("\n") : [];
    // The room is set from a timer, not in the effect itself (the React Compiler's rule): the next frame.
    const sized = setTimeout(() => {
      if (!turnIds) {
        setRoom(0);
        return;
      }
      setRoom(Math.round(at.current.viewport));
      fitRoom();
    }, 0);
    return () => clearTimeout(sized);
    // Only when the turn's rows change (a question sent, its answer added), not at every message update.
  }, [turnIds]); // eslint-disable-line react-hooks/exhaustive-deps

  // Pinned once per question sent, and again when the question's id changes (the server's id
  // replacing the phone's as the answer starts) unless the reader has moved the list since.
  const lastPin = useRef<{ token: string; id: string } | null>(null);
  const tookOver = useRef(false);
  const firstId = turnIds ? turnIds.split("\n")[0] : "";
  useEffect(() => {
    if (!firstId) return;
    const token = pinToken !== undefined ? String(pinToken) : firstId;
    const prev = lastPin.current;
    const newQuestion = !prev || prev.token !== token;
    if (!newQuestion && (prev.id === firstId || tookOver.current)) return;
    lastPin.current = { token, id: firstId };
    if (newQuestion) tookOver.current = false;
    cancelResize();
    opening.current = false;
    reading.current.settling = false;
    pinWanted.current = messages.findIndex((m) => m.id === firstId);
    const timer = setTimeout(pin, 50);
    return () => clearTimeout(timer);
  }, [firstId, pinToken]); // eslint-disable-line react-hooks/exhaustive-deps

  const update = useCallback((r: number) => {
    const { offset, viewport, content } = at.current;
    const far = content - r - (offset + viewport) > JUMP_AFTER_PT;
    setJump((j) => (j === far ? j : far));
  }, []);

  const onScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    at.current.offset = contentOffset.y;
    at.current.content = contentSize.height;
    const r = reading.current;
    // At another width it is the list being laid out again, not a move of the reader's.
    if (!r.settling && Math.abs(layoutMeasurement.width - r.width) < 1) {
      r.index = list.current?.getFirstVisibleIndex() ?? -1;
      const row = r.index >= 0 ? list.current?.getLayout(r.index) : undefined;
      r.share = row?.height ? (contentOffset.y - row.y) / row.height : 0;
    }
    update(room);
  }, [update, room]);

  const stayAtReading = useCallback(() => {
    const r = reading.current;
    const row = r.settling && r.index >= 0 ? list.current?.getLayout(r.index) : undefined;
    if (!row) return;
    at.current.offset = Math.max(0, row.y + r.share * row.height);
    list.current?.scrollToOffset({ offset: at.current.offset, animated: false });
  }, []);

  const onLayout = useCallback((e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (Math.abs(width - reading.current.width) >= 1) {
      reading.current.settling = reading.current.width > 0 && !opening.current;
      reading.current.width = width;
      // The keyboard's compensation below is for lines that stay where they are.
      cancelResize();
      at.current.viewport = height;
      fitRoom();
      return;
    }
    // The keyboard may change the viewport in several steps before a scroll
    // arrives. Keep the start of that movement, including for a partial undo.
    const previous = resize.current?.height ?? at.current.viewport;
    const offset = resize.current?.offset ?? at.current.offset;
    cancelResize();
    at.current.viewport = height;
    if (previous > height && height > 0) {
      const timer = setTimeout(() => {
        resize.current = null;
        // Initially stay at the measured end even if FlashList has just
        // reported an older scroll. Once touched, keep the same text visible.
        const next = opening.current ? at.current.content - height : offset + (previous - height);
        at.current.offset = Math.max(0, next);
        list.current?.scrollToOffset({ offset: at.current.offset, animated: false });
        update(room);
      }, 0);
      resize.current = { height: previous, offset, timer };
    }
    fitRoom();
  }, [cancelResize, fitRoom, update, room]);

  const onContentSizeChange = useCallback((_w: number, h: number) => {
    at.current.content = h;
    if (opening.current) {
      list.current?.scrollToEnd({ animated: false });
      // Where that leaves the list, now: a scroll to the end made this way may report no scroll event (the
      // browser build's FlashList), and the keyboard's compensation below starts from this offset.
      at.current.offset = Math.max(0, h - at.current.viewport);
    }
    fitRoom();
    stayAtReading();
    pin();
    // An answer growing under a pinned question moves the end away with no scroll at all: Jump to latest
    // must show from the content's own growth, not only from the next scroll event.
    update(room);
  }, [fitRoom, pin, stayAtReading, update, room]);
  const takeOver = useCallback(() => {
    cancelResize();
    opening.current = false;
    reading.current.settling = false;
    tookOver.current = true;
  }, [cancelResize]);

  const draw = renderMessage ?? (plainRow as (m: M) => ReactElement);
  const renderItem = useCallback(({ item }: ListRenderItemInfo<M>) => draw(item), [draw]);

  return (
    <View style={{ flex: 1 }} testID={testID}>
      <FlashList
        ref={list}
        data={messages as M[]}
        keyExtractor={keyOf}
        getItemType={typeOf}
        renderItem={renderItem}
        maintainVisibleContentPosition={{ startRenderingFromBottom: true }}
        onStartReached={onStartReached}
        onStartReachedThreshold={0.5}
        onScroll={onScroll}
        scrollEventThrottle={16}
        onLayout={onLayout}
        onContentSizeChange={onContentSizeChange}
        onScrollBeginDrag={takeOver}
        onTouchStart={takeOver}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={DRAG_DISMISS}
        ListFooterComponent={<View style={{ height: room + 16 }} testID="turn-room" />}
        testID={`${testID}-scroll`}
      />
      {jump ? <JumpToLatest onPress={() => list.current?.scrollToEnd({ animated: true })} /> : null}
    </View>
  );
}
