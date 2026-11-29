// Spike S4/S10's bench (only in builds with EXPO_PUBLIC_DEV_SCREENS=1: the
// browser tests' build, and the EAS "bench" profile for a phone): a
// conversation of `history` messages, then a question and an answer
// streamed into it at a model's pace, drawn by the real list (FlashList v2
// or PedsHub Tools' ScrollView list) and the real renderer, in the chat's
// KeyboardRoom with the question box.
//
// - In the browser tests (e2e/bench.spec.js) the answers come in
//   `globalThis.__soloclefBench`; the test starts the stream
//   (`globalThis.__soloclefBenchStart`) and reads `__soloclefBenchResult`
//   (when the stream started and ended); frames, long tasks and the CPU
//   profile are taken in the page (React's Profiler does not run in a
//   production build).
// - On a phone (.maestro/render-bench.yaml) the answers are made by
//   benchAnswers.js, the link says which list, how much history, and to
//   start at once (soloclef://dev/chat-bench?list=flash&history=100&autostart=1),
//   and the screen says what it measured once done: the JavaScript thread's
//   frames (requestAnimationFrame runs there on a phone), dropped and
//   longest. The UI thread's frames are read with the phone's own tools
//   (Android's gfxinfo, Xcode's Instruments): see docs/rendering.md.
import { useCallback, useEffect, useRef, useState } from "react";
import { View } from "react-native";

import { KeyboardRoom } from "../../ui/KeyboardRoom";
import { Screen } from "../../ui/Screen";
import { Text } from "../../ui/Text";
import { Composer } from "../chat/Composer";
import { MessageList, type MessageListHandle } from "../chat/list/MessageList";
import { liveText, type ListMessage } from "../chat/list/messages";
import { ScrollMessageList } from "../chat/list/ScrollMessageList";

export type BenchConfig = {
  list: "flash" | "scroll";
  /** Messages before the streamed turn. */
  history: number;
  /** Answers for the history, used in turn. */
  historyAnswers: string[];
  /** The answer streamed. */
  answer: string;
  /** It arrives this many characters every tickMs. */
  charsPerTick: number;
  tickMs: number;
};

type JsFrames = { frames: number; droppedPct: number; longestMs: number };
export type BenchResult = { streamStart?: number; streamEnd?: number; settled?: number; done: boolean; jsFrames?: JsFrames };

type G = typeof globalThis & { __soloclefBench?: BenchConfig; __soloclefBenchResult?: BenchResult; __soloclefBenchStart?: () => void };

const QUESTIONS = ["What do the sources say about dosing?", "Summarise the evidence.", "Which outcomes were measured?", "What are the risks?", "Make a table of the drugs."];

function historyOf(config: BenchConfig): ListMessage[] {
  return Array.from({ length: config.history }, (_, i): ListMessage => (i % 2 === 0
    ? { id: `h${i}`, role: "user", text: QUESTIONS[(i / 2) % QUESTIONS.length] }
    : { id: `h${i}`, role: "assistant", text: config.historyAnswers[Math.floor(i / 2) % config.historyAnswers.length] }));
}

type Params = { list?: string; history?: string; chars?: string; autostart?: string };

/** On a phone: the test answers made here, as the link asks. */
function madeConfig(params: Params): BenchConfig {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { makeAnswers } = require("./benchAnswers") as { makeAnswers: () => Record<string, string> };
  const answers = makeAnswers();
  return {
    list: params.list === "scroll" ? "scroll" : "flash",
    history: Number(params.history ?? 100) || 0,
    historyAnswers: answers["mixed-50k.md"].split(/\n(?=## )/).filter((s) => s.length > 400).slice(0, 12),
    answer: answers["mixed-50k.md"],
    charsPerTick: Number(params.chars ?? 40) || 40,
    tickMs: 40,
  };
}

/** The result the test reads: on the global object, outside React. */
function result(): BenchResult {
  const g = globalThis as G;
  if (!g.__soloclefBenchResult) g.__soloclefBenchResult = { done: false };
  return g.__soloclefBenchResult;
}

/** Counts the JavaScript thread's frames until the returned function is called. */
function countFrames(): () => JsFrames {
  const times: number[] = [];
  let on = true;
  const loop = (t: number) => {
    times.push(t);
    if (on) requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  return () => {
    on = false;
    const frame = 1000 / 60;
    let slots = 0;
    let dropped = 0;
    let longest = 0;
    for (let i = 1; i < times.length; i += 1) {
      const dt = times[i] - times[i - 1];
      const n = Math.max(1, Math.round(dt / frame));
      slots += n;
      dropped += n - 1;
      longest = Math.max(longest, dt);
    }
    return { frames: times.length, droppedPct: slots ? Math.round((dropped / slots) * 1000) / 10 : 0, longestMs: Math.round(longest) };
  };
}

export function ChatBench({ params = {} }: { params?: Params }) {
  const g = globalThis as G;
  const [config] = useState<BenchConfig>(() => g.__soloclefBench ?? madeConfig(params));
  const [messages, setMessages] = useState<ListMessage[]>(() => historyOf(config));
  const [pinned, setPinned] = useState<string | null>(null);
  const [summary, setSummary] = useState<string | null>(null);
  const list = useRef<MessageListHandle>(null);

  const start = useCallback(() => {
    const live = liveText("");
    setMessages((m) => [...m, { id: "q", role: "user", text: "Write the full report, with every table and formula." }, { id: "a", role: "assistant", text: "", live }]);
    setPinned("q");
    let end = 0;
    const stopCounting = countFrames();
    result().streamStart = performance.now();
    const timer = setInterval(() => {
      end = Math.min(config.answer.length, end + config.charsPerTick);
      const done = end >= config.answer.length;
      live.set(config.answer.slice(0, end), !done);
      if (done) {
        clearInterval(timer);
        result().streamEnd = performance.now();
        // Settled: the finished answer read and drawn (in parts between frames), then a breath.
        setTimeout(() => {
          const r = result();
          r.settled = performance.now();
          r.jsFrames = stopCounting();
          r.done = true;
          const seconds = Math.round(((r.streamEnd ?? 0) - (r.streamStart ?? 0)) / 100) / 10;
          setSummary(`Done: ${config.list}, ${config.history} messages, ${config.answer.length} characters in ${seconds} s; JS frames ${r.jsFrames.frames}, dropped ${r.jsFrames.droppedPct}%, longest ${r.jsFrames.longestMs} ms`);
        }, 3000);
      }
    }, config.tickMs);
  }, [config]);

  useEffect(() => {
    g.__soloclefBenchStart = start;
    if (params.autostart !== "1") return;
    const timer = setTimeout(start, 3000);
    return () => clearTimeout(timer);
  }, [g, start, params.autostart]);

  const List = config.list === "flash" ? MessageList : ScrollMessageList;
  return (
    <Screen edges={["top", "left", "right", "bottom"]} testID="bench">
      <KeyboardRoom>
        <View style={{ flex: 1 }}>
          {summary ? <Text variant="caption" tone="muted" testID="bench-summary" accessibilityLiveRegion="polite">{summary}</Text> : null}
          <List ref={list} messages={messages} pinnedId={pinned} testID="bench-messages" />
          <Composer scope={{ accountId: "bench" }} threadId={null} sources={[]} />
        </View>
      </KeyboardRoom>
    </Screen>
  );
}
