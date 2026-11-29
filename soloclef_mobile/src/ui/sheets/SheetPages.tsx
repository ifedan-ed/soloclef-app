// A second step inside a sheet is a page of the same sheet (plan §3.6), with
// Back to the step before: never a second sheet over the first.
import { useState } from "react";

export function useSheetPages<P extends string>(first: P) {
  const [stack, setStack] = useState<P[]>([first]);
  return {
    page: stack[stack.length - 1],
    depth: stack.length,
    push: (page: P) => setStack((s) => [...s, page]),
    back: () => setStack((s) => (s.length > 1 ? s.slice(0, -1) : s)),
  };
}
