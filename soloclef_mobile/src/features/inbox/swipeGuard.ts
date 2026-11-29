// What a row's swipe to delete tells its press, so one finger does one thing
// (features/inbox/InboxItemRow.tsx). The row is a Pressable inside a
// swipeable: a drag to the left also starts a press on the row, and a press
// held past ITEM_MENU_PRESS_MS is the long-press that opens the item's menu.
// A slow swipe is held that long too, so without this a swipe opened the
// menu as well as uncovering Delete. The rule:
//
// - a press that became a drag is the swipe's alone: its end is no tap, and
//   while it lasts (however long) it is no long-press;
// - a tap while Delete is uncovered only covers it again;
// - a still press, nothing uncovered, is a tap or a long-press as usual.
//
// One finger may reach the row in either order: a Pressable inside a scroll
// view gets its press-in late (React Native holds it back ~130 ms to tell a
// tap from a scroll), so a quick drag can start before the press does. So a
// press-in clears the drag mark only when the last finger is gone (its
// press ended, or the swipe settled), never the drag of the same finger.
//
// Plain state, no React, so it is tested on its own (tests/inbox-swipe.test.ts).

export type SwipeGuard = {
  /** The row's press began (onPressIn): a new press, unless this finger is already dragging. */
  pressStarts: () => void;
  /** The row's press ended, released or cancelled (onPressOut). */
  pressEnds: () => void;
  /** The swipeable began moving the row: this press is a drag now. */
  dragStarts: () => void;
  /** Delete is uncovered (the row settled open) or covered again; either way the drag is over. */
  setOpen: (open: boolean) => void;
  /**
   * At a press's end, what it was: "tap", an ordinary tap; "swipe", the end of
   * a drag or of the menu's hold, which does nothing; "close", a tap while
   * Delete is uncovered, which only covers it again (the caller closes it).
   */
  pressWas: () => "tap" | "swipe" | "close";
  /** When the press is held long enough for the menu: true when the press is a drag, or Delete is uncovered. */
  longPressIsForSwipe: () => boolean;
  /** The menu opened from this press: its release is no tap (it must not also open the item). */
  heldForMenu: () => void;
};

export function swipeGuard(): SwipeGuard {
  let dragged = false;
  // The menu opened from the press now on the row.
  let held = false;
  // Whether a finger is on the row now, by its press or its drag, whichever came first.
  let touching = false;
  // Open until the closing has finished: a tap closes the swipe before the press ends, and that press must not count.
  let open = false;
  return {
    pressStarts: () => {
      if (!touching) {
        dragged = false;
        held = false;
      }
      touching = true;
    },
    pressEnds: () => {
      touching = false;
    },
    dragStarts: () => {
      dragged = true;
      touching = true;
    },
    setOpen: (value) => {
      open = value;
      // The row settled: the finger that moved it has gone (its press may never have begun).
      touching = false;
    },
    pressWas: () => {
      // The release of a hold that opened the menu.
      if (held) {
        held = false;
        return "swipe";
      }
      // The end of a drag: where it let go decides open or closed.
      if (dragged) {
        dragged = false;
        return "swipe";
      }
      return open ? "close" : "tap";
    },
    // Not reset here: the press goes on after the menu's moment, and its end must still read as the drag's.
    longPressIsForSwipe: () => dragged || open,
    heldForMenu: () => {
      held = true;
    },
  };
}
