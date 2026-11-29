// Whether the sheet some work was started from is still open, for work that
// may finish after the person closed it: its X, the backdrop and Android's
// back all close a sheet, whatever it is waiting for. Such work then does
// nothing, since the person chose to stay where they were
// (features/server/ChangeServerSheet.tsx: a server check that answers after
// the sheet was closed changes no server).
//
// Drawn by the queue (sheetQueue.ts, SheetHost.tsx), the sheet counts as
// closed once it starts to slide away or another sheet takes its place; drawn
// on its own (a test), once it unmounts.
import { useCallback, useEffect, useRef } from "react";

import { sheets as appQueue, type SheetQueue } from "./sheetQueue";

export function useSheetOpen(queue: Pick<SheetQueue, "snapshot" | "subscribe"> = appQueue): () => boolean {
  const open = useRef(true);
  useEffect(() => {
    const mine = queue.snapshot();
    const stillMine = () => {
      const now = queue.snapshot();
      return now.visible && now.key === mine.key;
    };
    open.current = !mine.current || stillMine();
    const off = mine.current
      ? queue.subscribe(() => {
          if (!stillMine()) open.current = false;
        })
      : () => {};
    return () => {
      off();
      open.current = false;
    };
  }, [queue]);
  return useCallback(() => open.current, []);
}
