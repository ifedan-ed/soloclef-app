// How often a streaming answer is drawn again (plan §3.4, "Drawing"): at most
// once every PAINT_MS. The first text is drawn at once (the plan's "first
// token within 300 ms"), the newest text then every PAINT_MS while more
// arrives, and the last text always, so the end of an answer is never held
// back. Between paints, arriving text only replaces what is waiting.
import { useEffect, useRef, useState } from "react";

/** A streaming answer is drawn at most once every 120 ms. docs/limits.md, "Chat". */
export const PAINT_MS = 120;

type Timers = {
  now: () => number;
  set: (fn: () => void, ms: number) => unknown;
  clear: (handle: unknown) => void;
};

const realTimers: Timers = {
  now: () => Date.now(),
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export type Pacer<T> = {
  /** A newer value: drawn now if PAINT_MS has passed since the last paint, else at the next paint. */
  push: (value: T) => void;
  /** Draws what is waiting now (the stream ended). */
  flush: () => void;
  /** Drops what is waiting (the answer left the screen). */
  cancel: () => void;
};

export function createPacer<T>(paint: (value: T) => void, every = PAINT_MS, timers: Timers = realTimers): Pacer<T> {
  let lastPaint = Number.NEGATIVE_INFINITY;
  let waiting: { value: T } | null = null;
  let timer: unknown = null;
  const draw = () => {
    timer = null;
    if (!waiting) return;
    const { value } = waiting;
    waiting = null;
    lastPaint = timers.now();
    paint(value);
  };
  return {
    push(value) {
      waiting = { value };
      if (timer !== null) return;
      const due = lastPaint + every - timers.now();
      if (due <= 0) draw();
      else timer = timers.set(draw, due);
    },
    flush() {
      if (timer !== null) timers.clear(timer);
      draw();
    },
    cancel() {
      if (timer !== null) timers.clear(timer);
      timer = null;
      waiting = null;
    },
  };
}

/** `text` as drawn: while `live`, at most once every PAINT_MS; once not live, at once. */
export function usePacedText(text: string, live: boolean, every = PAINT_MS): string {
  const [shown, setShown] = useState(text);
  const pacer = useRef<Pacer<string> | null>(null);
  useEffect(() => {
    const made = createPacer<string>(setShown, every);
    pacer.current = made;
    return () => {
      made.cancel();
      pacer.current = null;
    };
  }, [every]);
  useEffect(() => {
    if (!pacer.current) return;
    pacer.current.push(text);
    if (!live) pacer.current.flush();
  }, [text, live]);
  return shown;
}
