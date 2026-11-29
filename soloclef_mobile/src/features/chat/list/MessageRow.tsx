// One row of the conversation: a question in a quiet bubble on the right
// (the web's user message), or an answer as native Markdown under it. An
// answer being written subscribes to its live source alone and is drawn at
// most every PAINT_MS (lib/render/paint.ts). Rows are memoized: drawing one
// never draws the others.
import { memo, useSyncExternalStore } from "react";
import { View } from "react-native";

import { usePacedText } from "../../../lib/render/paint";
import { Markdown } from "../../../ui/markdown/Markdown";
import { Text } from "../../../ui/Text";
import { makeStyles } from "../../../ui/theme/ThemeProvider";
import { gutter, radius, space } from "../../../ui/theme/tokens";
import type { ListMessage, LiveText } from "./messages";

function LiveAnswer({ live }: { live: LiveText }) {
  const text = useSyncExternalStore(live.subscribe, live.text);
  const streaming = useSyncExternalStore(live.subscribe, live.streaming);
  const shown = usePacedText(text, streaming);
  // Until the last text is painted, it is still the streaming drawing.
  return <Markdown text={shown} streaming={streaming || shown !== text} testID="answer-live" />;
}

export const MessageRow = memo(function MessageRow({ message }: { message: ListMessage }) {
  const st = useStyles();
  if (message.role === "user") {
    return (
      <View style={st.questionRow} testID="question">
        <View style={st.bubble}>
          <Text selectable>{message.text}</Text>
        </View>
      </View>
    );
  }
  return (
    <View style={st.answerRow} testID="answer">
      {message.live ? <LiveAnswer key={message.id} live={message.live} /> : <Markdown key={message.id} text={message.text} />}
    </View>
  );
});

const useStyles = makeStyles((c) => ({
  questionRow: { paddingHorizontal: gutter, paddingTop: space[6], alignItems: "flex-end" },
  bubble: { maxWidth: "85%", backgroundColor: c.muted, borderRadius: radius.lg + 4, paddingHorizontal: space[4], paddingVertical: space[2] + 2 },
  answerRow: { paddingHorizontal: gutter, paddingTop: space[4] },
}));
