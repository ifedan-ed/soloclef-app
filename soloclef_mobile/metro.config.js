// Expo's Metro config, with two changes. KaTeX is left out of the bundle.
// micromark-extension-math (the maths syntax the web's remark-math uses, read
// by lib/render/parse.ts) also exports the half that writes HTML with KaTeX;
// Metro bundles what a package's index imports whether used or not, so
// KaTeX (265 KB) came along unused. The app draws maths with MathJax
// (lib/render/math.ts). Bundling only: the native fingerprint is the same.
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName === 'katex' && /micromark-extension-math/.test(context.originModulePath)) return { type: 'empty' };
  return context.resolveRequest(context, moduleName, platform);
};

// Mermaid's browser bundle is taken in as text, for the diagram's WebView and
// the browser build's page to run (metro.transformer.js). Also
// bundling only.
config.transformer.babelTransformerPath = require.resolve('./metro.transformer');

module.exports = config;
