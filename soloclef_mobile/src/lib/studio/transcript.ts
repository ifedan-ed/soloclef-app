// An audio overview's transcript (the artifact's Markdown: "**Host:** …"
// paragraphs, as the web's podcast player reads it) in turns, and which
// turn is being spoken: the transcript has no timings, so the turn is
// estimated from how far through the audio playback is, by characters. Good
// enough to follow along; never claimed to be exact.
export interface TranscriptLine {
  key: string;
  label: string;
  text: string;
}

export function linesFromMarkdown(markdown: string): TranscriptLine[] {
  const lines: TranscriptLine[] = [];
  for (const [index, block] of markdown.split(/\n\n+/).entries()) {
    const match = /^\*\*(.+?):\*\*\s*([\s\S]*)$/.exec(block.trim());
    if (!match) continue;
    lines.push({ key: `md-${index}`, label: match[1], text: match[2].trim() });
  }
  return lines;
}

/** The index of the turn probably being spoken at `position` of `duration` seconds, by share of characters; -1 before playback has a duration. */
export function turnAtTime(lines: readonly TranscriptLine[], position: number, duration: number): number {
  if (!lines.length || !(duration > 0)) return -1;
  const total = lines.reduce((sum, line) => sum + line.text.length + line.label.length + 1, 0);
  const target = Math.max(0, Math.min(1, position / duration)) * total;
  let seen = 0;
  for (let i = 0; i < lines.length; i += 1) {
    seen += lines[i].text.length + lines[i].label.length + 1;
    if (target < seen) return i;
  }
  return lines.length - 1;
}
