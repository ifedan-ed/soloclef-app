// Mermaid's own browser bundle, as text: Metro serves the file as a string
// (metro.transformer.js), for a diagram's WebView or the browser build's
// page to run. Required only when the first diagram is drawn, so an app that
// shows none never builds the 3.5 MB string in memory.
let script: string | null = null;

export function mermaidScript(): string {
  // A require, not an import: it runs only here, when the first diagram draws (an import would build the string at start).
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  if (script === null) script = require("mermaid/dist/mermaid.min.js") as string;
  return script;
}
