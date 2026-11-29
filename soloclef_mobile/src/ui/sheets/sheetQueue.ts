// One modal at a time (plan §3.6). iOS presents one view controller at a
// time: a second sheet, a system picker, a share sheet or a sign-in sheet
// asked for while a sheet is still on screen (or still sliding away) does not
// open, or opens and is torn down. So every sheet goes through this queue:
//
// - open(): nothing showing, it shows. Something showing: that one closes
//   first, and this one opens once it has gone (the latest ask wins).
// - close(after): `after` runs only once the sheet has gone from the screen
//   (dismissed(): the Modal's onDismiss on iOS and the browser build; on
//   Android, which has no onDismiss, the frame after it is hidden). A choice
//   made in a sheet runs as an `after`.
// - whenClear(fn): for a system picker, a share sheet, the sign-in sheet:
//   fn runs at once if no sheet shows, otherwise once the one showing has gone.
//
// A second step inside a sheet is a page of that sheet (SheetPages.tsx), never
// a second sheet. ui/sheets/SheetHost.tsx draws what this says.
//
// The app's queue puts the keyboard away before a sheet opens (open), as
// PedsHub Tools does before its sheets, menus and drawer: none opens over a
// keyboard left up, and the keyboard is not handed back to the box underneath
// as it closes. A field on the sheet itself (Rename) brings it back for that
// field, from the tap that opened it. whenClear leaves the keyboard alone: it
// also runs things nobody tapped for (the notifications question once an
// answer has finished, while the next question may be being typed).
import { Keyboard } from "react-native";

export type SheetRequest = { kind: string; props?: object };

export type SheetSnapshot = {
  /** The sheet on screen (or going), if any. */
  current: SheetRequest | null;
  /** False while it slides away. */
  visible: boolean;
  /** A new number for each sheet shown, so its pages start afresh. */
  key: number;
};

type Pending = { type: "sheet"; request: SheetRequest } | { type: "action"; run: () => void };

export class SheetQueue {
  /** Runs as a sheet is asked for: the app's queue puts the keyboard away. */
  private readonly beforeOpen: () => void;

  constructor(beforeOpen: () => void = () => {}) {
    this.beforeOpen = beforeOpen;
  }

  private state: SheetSnapshot = { current: null, visible: false, key: 0 };
  private afterDismiss: (() => void)[] = [];
  private pending: Pending | null = null;
  private readonly listeners = new Set<() => void>();

  readonly subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };

  readonly snapshot = (): SheetSnapshot => this.state;

  private set(next: Partial<SheetSnapshot>): void {
    this.state = { ...this.state, ...next };
    this.listeners.forEach((fn) => fn());
  }

  private show(request: SheetRequest): void {
    this.set({ current: request, visible: true, key: this.state.key + 1 });
  }

  private hide(): void {
    if (this.state.current && this.state.visible) this.set({ visible: false });
  }

  /** Whether a sheet is on screen or still going. */
  get busy(): boolean {
    return this.state.current !== null;
  }

  open(kind: string, props?: object): void {
    this.beforeOpen();
    const request = { kind, props };
    if (!this.state.current) {
      this.show(request);
      return;
    }
    this.pending = { type: "sheet", request };
    this.hide();
  }

  close(after?: () => void): void {
    if (!this.state.current) {
      if (after) after();
      return;
    }
    if (after) this.afterDismiss.push(after);
    this.hide();
  }

  whenClear(run: () => void): void {
    if (!this.state.current) {
      run();
      return;
    }
    this.pending = { type: "action", run };
    this.hide();
  }

  /** The sheet has gone from the screen. A report while it is still showing (or with none) changes nothing. */
  dismissed(): void {
    if (!this.state.current || this.state.visible) return;
    this.set({ current: null, visible: false });
    for (const fn of this.afterDismiss.splice(0)) {
      try {
        fn();
      } catch {
        // One choice failing doesn't keep the others from running.
      }
    }
    const next = this.pending;
    // An `after` that opened a sheet itself goes first; what was waiting follows that one.
    if (!next || this.state.current) return;
    this.pending = null;
    if (next.type === "sheet") this.show(next.request);
    else next.run();
  }
}

/** The app's one queue: the keyboard goes down before a sheet opens. */
export const sheets = new SheetQueue(() => Keyboard.dismiss());
