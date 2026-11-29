// The browser build's zeroLeftovers.ts: nothing to drop. Zero kept its copy in
// IndexedDB there, and the browser build is the tests'. A file of its own,
// not the Platform.OS check alone: Metro bundles a require() whichever branch
// runs, and expo-sqlite's web worker imports a .wasm file Metro cannot
// resolve, so `expo export -p web` (the e2e build) failed from 2026-11-13.

/** Does nothing in the browser build (zeroLeftovers.ts is the phone's). */
export function dropZeroLeftovers(): void {}
