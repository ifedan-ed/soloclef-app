// One Inbox row, as the web draws it. Unread rows are bold with a dot. A row
// is one button that marks it read and opens what it is about. Any row is
// deleted with a swipe to the left (its red Delete), from its long-press menu
// (the web's ⋯ menu), or with the screen reader's Delete action; a running
// job's row has none of them until the job has finished (isRunning: the
// server keeps it). A swipe never opens the menu: the menu's hold gives way
// once the finger moves, and swipeGuard.ts keeps a drag's end from being a
// tap.
import { useRef, useState } from "react";
import { Pressable, View, type AccessibilityActionEvent } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import ReanimatedSwipeable, { type SwipeableMethods } from "react-native-gesture-handler/ReanimatedSwipeable";

import type { InboxItem } from "../../lib/api/models";
import { feel } from "../../ui/haptics";
import { Icon } from "../../ui/Icon";
import { Text } from "../../ui/Text";
import { makeStyles, useTheme } from "../../ui/theme/ThemeProvider";
import { gutter, radius, space } from "../../ui/theme/tokens";
import { formatTime, isRunning, rowLabel } from "./inboxModel";
import { swipeGuard, type SwipeGuard } from "./swipeGuard";
import type { Target } from "./targets";

type Props = {
  item: InboxItem;
  target: Target | null;
  now: Date;
  onMarkRead: (item: InboxItem) => void;
  onOpen: (item: InboxItem, target: Target) => void;
  /** Its menu (a long-press): Delete. */
  onActions: (item: InboxItem) => void;
  onDelete: (item: InboxItem) => void;
  /** Deleting is sent at once, never queued: off with no connection. */
  canDelete: boolean;
};

const DELETE_ACTION = [{ name: "delete", label: "Delete" }];

/** A press held this long opens an item's menu, as on a note's row. docs/limits.md, "Inbox and push". */
export const ITEM_MENU_PRESS_MS = 400;
/**
 * A press held for the menu must stay this still (points): a finger that
 * moves further is a swipe or a scroll, and the hold gives way. The swipe
 * starts at 10 pt too (ReanimatedSwipeable's dragOffsetFromRightEdge), so
 * no movement is both. docs/limits.md, "Inbox and push".
 */
export const ITEM_MENU_SLOP_PT = 10;
/** A row dragged this far to the left stays open on its red Delete; less springs back. docs/limits.md, "Inbox and push". */
export const SWIPE_OPEN_PT = 40;

/** The red Delete a swipe to the left uncovers. */
function SwipeDelete({ onPress, id, uncovered }: { onPress: () => void; id: number; uncovered: boolean }) {
  const st = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable
      // Behind the row it stays out of a screen reader's way (the row offers Delete as its action); uncovered, it is a button like any other.
      aria-hidden={!uncovered}
      importantForAccessibility={uncovered ? "auto" : "no-hide-descendants"}
      accessibilityRole="button"
      accessibilityLabel="Delete"
      onPress={() => {
        feel("delete");
        onPress();
      }}
      style={[st.swipeDelete, { backgroundColor: colors.destructive }]}
      testID={`inbox-delete-${id}`}
    >
      <Icon name="delete" size={18} color={colors.destructiveFg} />
      <Text variant="caption" style={{ color: colors.destructiveFg }}>
        Delete
      </Text>
    </Pressable>
  );
}

/** A row with its swipe to delete around it. */
export function InboxItemRow(props: Props) {
  const st = useStyles();
  const { item, onDelete, canDelete } = props;
  const [uncovered, setUncovered] = useState(false);
  const swipe = useRef<SwipeableMethods>(null);
  // One guard per row for its life: the row's press and the swipe it may become share it (swipeGuard.ts).
  const [guard] = useState<SwipeGuard>(swipeGuard);
  // From an event only (a tap on an open row): the ref is never read while rendering.
  const closeSwipe = () => swipe.current?.close();
  return (
    <ReanimatedSwipeable
      ref={swipe}
      enabled={canDelete && !isRunning(item)}
      // A drag either way is the swipe's: opening a covered row, or covering an open one again.
      onSwipeableOpenStartDrag={() => guard.dragStarts()}
      onSwipeableCloseStartDrag={() => guard.dragStarts()}
      onSwipeableWillOpen={() => {
        guard.setOpen(true);
        setUncovered(true);
      }}
      onSwipeableWillClose={() => setUncovered(false)}
      onSwipeableClose={() => guard.setOpen(false)}
      friction={2}
      rightThreshold={SWIPE_OPEN_PT}
      overshootRight={false}
      containerStyle={st.swipe}
      renderRightActions={(_progress, _translation, methods) => (
        <SwipeDelete
          id={item.id}
          uncovered={uncovered}
          onPress={() => {
            methods.close();
            onDelete(item);
          }}
        />
      )}
    >
      <InboxItemContent {...props} guard={guard} closeSwipe={closeSwipe} />
    </ReanimatedSwipeable>
  );
}

function statusOf(item: InboxItem): "failed" | "working" | null {
  const meta = (item.metadata ?? {}) as Record<string, unknown>;
  if (item.type === "insufficient_credits" || meta.status === "failed") return "failed";
  if (isRunning(item)) return "working";
  return null;
}

function InboxItemContent({ item, target, now, onMarkRead, onOpen, onActions, onDelete, canDelete, guard, closeSwipe }: Props & { guard: SwipeGuard; closeSwipe: () => void }) {
  const st = useStyles();
  const { colors } = useTheme();
  const unread = !item.read;
  // A running job's row cannot be deleted: no menu, no screen-reader Delete (and no swipe, above).
  const running = isRunning(item);
  const actions = canDelete && !running ? DELETE_ACTION : undefined;
  const onAction = (e: AccessibilityActionEvent) => {
    if (e.nativeEvent.actionName === "delete") onDelete(item);
  };
  // The menu's hold is a gesture of its own beside the swipe's pan, not the Pressable's onLongPress: it
  // fails as soon as the finger moves ITEM_MENU_SLOP_PT, so a swipe, however slow, never becomes it,
  // whichever of the two learns of the finger first.
  const hold = Gesture.LongPress()
    .enabled(!running)
    .minDuration(ITEM_MENU_PRESS_MS)
    .maxDistance(ITEM_MENU_SLOP_PT)
    .runOnJS(true)
    .onStart(() => {
      if (guard.longPressIsForSwipe()) return;
      // The finger lifts after this: that release must not open the item too.
      guard.heldForMenu();
      feel("choice");
      onActions(item);
    });

  const status = statusOf(item);
  return (
    <GestureDetector gesture={hold}>
      <Pressable
      testID={`inbox-item-${item.id}`}
      accessibilityRole="button"
      accessibilityLabel={rowLabel(item, now)}
      accessibilityHint={target ? "Opens what it is about" : "Marks it read"}
      accessibilityActions={actions}
      onAccessibilityAction={onAction}
      onPressIn={guard.pressStarts}
      onPressOut={guard.pressEnds}
      onPress={() => {
        const was = guard.pressWas();
        if (was === "close") closeSwipe();
        if (was !== "tap") return;
        feel("choice");
        onMarkRead(item);
        if (target) onOpen(item, target);
      }}
      style={({ pressed }) => [st.row, st.surface, unread && st.unread, pressed && { backgroundColor: colors.muted }]}
    >
      <View style={st.head}>
        {status === "failed" ? <Icon name="failed" size={16} color={colors.dangerText} /> : status === "working" ? <Icon name="clock" size={16} color={colors.mutedFg} /> : null}
        <Text variant="small" numberOfLines={1} style={[st.title, unread && st.bold]}>
          {item.title}
        </Text>
        {unread ? <View style={[st.dot, { backgroundColor: colors.brand }]} /> : null}
      </View>
      <Text variant="caption" tone="muted" numberOfLines={2}>
        {item.message}
      </Text>
      <Text variant="caption" tone="muted" style={st.time}>
        {formatTime(item.created_at, now)}
      </Text>
      </Pressable>
    </GestureDetector>
  );
}

const useStyles = makeStyles((c) => ({
  swipe: { marginHorizontal: gutter - space[2], borderRadius: radius.md },
  row: { paddingHorizontal: space[2], paddingVertical: space[2], borderRadius: radius.md, gap: 2 },
  // Opaque, so the red Delete behind shows only when the row is swiped.
  surface: { backgroundColor: c.bg },
  unread: { backgroundColor: c.panel },
  swipeDelete: { width: 88, alignItems: "center", justifyContent: "center", gap: 2, borderRadius: radius.md, marginLeft: space[2] },
  head: { flexDirection: "row", alignItems: "flex-start", gap: space[2] },
  title: { flex: 1, fontWeight: "500" },
  bold: { fontWeight: "700" },
  dot: { width: 7, height: 7, borderRadius: 4, marginTop: 6 },
  time: { marginTop: 2, marginRight: "auto" },
}));
