// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    // dist: the browser build the e2e tests run; openapi.d.ts: generated from openapi.json (npm run api:types);
    // tools/: evaluations with their own npm projects, not part of the app.
    ignores: ['dist/*', 'src/lib/api/openapi.d.ts', 'tools/enriched-eval/build/*'],
  },
  {
    files: ['e2e/**/*.js', 'jest.setup.js', 'scripts/**/*.{js,mjs}', 'tools/**/*.{js,mjs}', 'metro.config.js', 'metro.transformer.js'],
    languageOptions: { globals: { require: 'readonly', module: 'writable', process: 'readonly', __dirname: 'readonly', console: 'readonly', Buffer: 'readonly' } },
  },
  {
    // Maestro's GraalJS scripts: Maestro injects these (output, http, json, the flow's env).
    files: ['.maestro/**/*.js'],
    languageOptions: { globals: { output: 'writable', http: 'readonly', json: 'readonly', console: 'readonly', SERVER_URL: 'readonly', ACTION: 'readonly', QUESTION: 'readonly', MAESTRO_E2E_API_REFRESH: 'readonly' } },
    rules: { 'no-unused-vars': ['warn', { caughtErrors: 'none' }] },
  },
]);
