// An answer's Markdown, drawn natively (plan §3.5), from a finished answer
// or one still streaming (lib/render/blocks.ts reads it; ui/markdown/
// Blocks.tsx draws each block):
//
// - Streaming: read again at each paint (the paint rate is the caller's,
//   lib/render/paint.ts), parsing only the open block; finished blocks keep
//   their drawing.
// - Finished, short (READ_AT_ONCE_CHARS) or read before: read whole at once.
// - Finished and long, first shown: the first part at once, the rest a part
//   at a time between frames (lib/render/slices.ts), so a 50 KB answer never
//   holds the screen for its whole reading.
// - The saved answer replacing the stream (`[citation:…]` for `[n]`): the
//   streamed drawing stays until the saved one is read, then the two swap in
//   a transition React can spread over frames.
// - Citations are numbered 1, 2, 3… across the whole answer, in the order
//   first cited (lib/render/citations.ts, numberCitations), once per text:
//   every chip of the answer reads its number from the shared context.
//
// Links open in the browser sheet once no sheet shows (ui/sheets), a mail
// link in the mail app; a citation's tap is the caller's (the chat's
// citation sheet, features/chat/ChatPane.tsx). A note's preview passes `showHtml`, so nothing written in it
// is hidden (ui/markdown/Inline.tsx).
//
// The words are selectable (the system's long press, handles and Copy),
// block by block (ui/ReadingText.tsx: a UITextView on the iPhone, where
// React Native's Text offers only Copy of a whole block). A selection
// cannot run from one block into the next: the whole answer as one text is
// the Select text sheet's (features/chat/SelectTextSheet.tsx).
import * as WebBrowser from "expo-web-browser";
import { memo, startTransition, useContext, useEffect, useMemo, useState } from "react";
import { Linking, View } from "react-native";

import { BlockReader, FIRST_PART_CHARS, peekFinished, READ_AT_ONCE_CHARS, readFinished, readFinishedInSlices, type ReadAnswer } from "../../lib/render/blocks";
import { numberCitations, type CitationNumbers, type CitationToken } from "../../lib/render/citations";
import { sheets } from "../sheets/sheetQueue";
import { BlockView } from "./Blocks";
import { DocumentPathContext, MarkdownContext, type MarkdownShared } from "./context";
import { useMarkdownStyles } from "./styles";

const openLink = (url: string) => {
  if (/^mailto:/i.test(url)) {
    void Linking.openURL(url).catch(() => {});
    return;
  }
  sheets.whenClear(() => void WebBrowser.openBrowserAsync(url).catch(() => {}));
};

type Shown = { text: string; read: ReadAnswer; done: boolean };

/** What a finished answer shows when it first mounts: all of it if it is short or read before, else its first part. */
function firstShown(text: string, reader: BlockReader): Shown {
  const hit = peekFinished(text);
  if (hit) return { text, read: hit, done: true };
  if (text.length <= READ_AT_ONCE_CHARS) return { text, read: readFinished(text), done: true };
  const blank = text.indexOf("\n\n", FIRST_PART_CHARS);
  return { text, read: reader.read(text.slice(0, blank < 0 ? text.length : blank + 2), false), done: false };
}

export const Markdown = memo(function Markdown({ text, streaming = false, onCitation, onLink = openLink, showHtml = false, selectable = true, numbers: given, testID }: {
  text: string;
  /** Still being written: read again block by block at each paint. */
  streaming?: boolean;
  onCitation?: (token: CitationToken) => void;
  onLink?: (url: string) => void;
  /** Raw HTML the renderer does not style shows as written (a note's preview). */
  showHtml?: boolean;
  /** The words take the system's selection; off where a long press is the screen's own gesture. */
  selectable?: boolean;
  /**
   * The citations' numbers when this text is one part of a longer answer: the
   * whole answer's (an answer with a tool card between two texts numbers its
   * chips across both, as the website does). Without it, this text's own.
   */
  numbers?: CitationNumbers;
  testID?: string;
}) {
  const st = useMarkdownStyles();
  const [reader] = useState(() => new BlockReader());
  const [finished, setFinished] = useState<Shown | null>(() => (streaming ? null : firstShown(text, reader)));
  // While streaming, this paint's reading; once not, the last streamed one (kept until the saved answer is read).
  const streamed = useMemo(() => (streaming ? reader.read(text, false) : reader.last), [reader, text, streaming]);
  const needsReading = !streaming && !(finished?.text === text && finished.done);
  const fromStream = !streaming && streamed !== null && finished?.text !== text;

  useEffect(() => {
    if (!needsReading) return;
    return readFinishedInSlices(
      text,
      (read, done) => {
        // A streamed drawing stays until the saved answer is read whole.
        if (!done && fromStream) return;
        startTransition(() => setFinished({ text, read, done }));
      },
      reader,
    );
  }, [text, needsReading, fromStream, reader]);

  const read = streaming ? streamed : finished && finished.text === text ? finished.read : (streamed ?? finished?.read ?? null);
  // While streaming, read.urlMap is the reader's one Map: the context stays the same object from paint to paint.
  const urls = read?.urlMap;
  // A document's path opens the document where the screen says how (DocumentPathContext).
  const onDocumentPath = useContext(DocumentPathContext);
  // Numbered from the whole text, not the blocks read so far, so a long answer read in parts keeps one sequence.
  // A text with no citation gets the one shared empty numbering: a streaming answer's context stays the same object.
  const own = useMemo(() => (given ? null : numberCitations(text)), [text, given]);
  const numbers = given ?? own!;
  const shared = useMemo<MarkdownShared>(() => ({ onCitation, onLink, onDocumentPath, showHtml, selectable, urls: urls ?? new Map(), numbers }), [onCitation, onLink, onDocumentPath, showHtml, selectable, urls, numbers]);
  return (
    <MarkdownContext.Provider value={shared}>
      <View style={st.root} testID={testID} aria-busy={streaming || undefined}>
        {read?.blocks.map((block) => (
          <BlockView key={block.index} block={block} />
        ))}
      </View>
    </MarkdownContext.Provider>
  );
});
