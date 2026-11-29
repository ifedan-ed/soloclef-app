// The Metro transformer: Expo's own, except for one file. Mermaid's browser
// bundle (node_modules/mermaid/dist/mermaid.min.js) is wanted as its text,
// not as a module to run in Hermes: the phone runs it inside a diagram's
// WebView and the browser build inside a <script> (src/lib/render/mermaid/
// mermaidScript.ts), the way the website runs mermaid in its page. So that
// one file becomes `module.exports = "<its source>"`, and Babel never parses
// 3.5 MB of minified code it would only have to pass through. Bundling only:
// no native code changes, so over-the-air updates can carry it.
const upstream = require('@expo/metro-config/build/babel-transformer');

/** The one file served as text; a path match, so a hoisted or nested copy of mermaid both count. */
const MERMAID_BUNDLE = /(^|[\\/])node_modules[\\/]mermaid[\\/]dist[\\/]mermaid\.min\.js$/;

module.exports = {
  ...upstream,
  // Metro keeps transformed files by this key: a change here must not be hidden by Expo's own key.
  getCacheKey: (...args) => `${upstream.getCacheKey ? upstream.getCacheKey(...args) : ''}:mermaid-as-text-2`,
  transform(args) {
    if (MERMAID_BUNDLE.test(args.filename)) return upstream.transform({ ...args, src: `module.exports = ${JSON.stringify(args.src)};` });
    return upstream.transform(args);
  },
};
