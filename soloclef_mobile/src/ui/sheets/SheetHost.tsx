// Draws the sheet the queue (sheetQueue.ts) says is showing, and tells the
// queue when it has gone: the Modal's onDismiss on iOS and in the browser
// build; on Android, which has none, the frame after it is hidden. If an
// onDismiss never comes (a Modal torn down by a navigation), the queue is
// told after DISMISS_FALLBACK_MS, so nothing waits for ever.
import { useEffect, useSyncExternalStore, type ComponentType } from "react";
import { Platform } from "react-native";

import { Sheet } from "./Sheet";
import { SheetChoiceHost } from "./SheetChoice";
import { sheets } from "./sheetQueue";

/** A sheet's onDismiss is waited for at most this long: 900 ms. docs/limits.md, "Interface". */
export const DISMISS_FALLBACK_MS = 900;

/** What every sheet's content is given. */
export type SheetContentProps<P = object> = {
  props: P;
  /** Close this sheet; `after` runs once it has gone. */
  close: (after?: () => void) => void;
};

export type SheetDefinition = { Content: ComponentType<SheetContentProps<never>>; tall?: boolean };

export function SheetHost({ catalog }: { catalog: Record<string, SheetDefinition> }) {
  const state = useSyncExternalStore(sheets.subscribe, sheets.snapshot, sheets.snapshot);
  const going = !!state.current && !state.visible;
  useEffect(() => {
    if (!going) return;
    const timer = setTimeout(() => sheets.dismissed(), Platform.OS === "android" ? 0 : DISMISS_FALLBACK_MS);
    return () => clearTimeout(timer);
  }, [going, state.key]);
  const def = state.current ? catalog[state.current.kind] : undefined;
  if (!state.current || !def) return null;
  const Content = def.Content as ComponentType<SheetContentProps<object>>;
  return (
    <Sheet open={state.visible} onClose={() => sheets.close()} onDismiss={() => sheets.dismissed()} tall={def.tall} testID={`sheet-${state.current.kind}`}>
      {/* A <Select> in the sheet picks on a page of it (SheetChoice.tsx). */}
      <SheetChoiceHost key={state.key} close={() => sheets.close()}>
        <Content props={state.current.props ?? {}} close={(after) => sheets.close(after)} />
      </SheetChoiceHost>
    </Sheet>
  );
}
