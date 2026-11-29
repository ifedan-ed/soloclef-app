// The fetch a chat stream is read with. On a phone it is expo/fetch, whose
// Response has a body that streams as the bytes arrive (React Native's own
// fetch hands the body over only at the end); in the browser build it is the
// browser's. PedsHub Tools does the same (mobile/src/lib/stream.ts).
import { fetch as expoFetch } from "expo/fetch";
import { Platform } from "react-native";

import type { FetchLike } from "../api/client";

export const streamFetch: FetchLike = (url, init) =>
  (Platform.OS === "web" ? globalThis.fetch(url, init) : (expoFetch as unknown as FetchLike)(url, init));
