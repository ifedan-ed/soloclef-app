// The fetch a server-sent stream is read with (research results arriving one
// event at a time, plan §2.2 "SSE through expo/fetch"). On a phone it is
// expo/fetch, whose Response has a body that streams as the bytes arrive
// (React Native's own fetch hands the body over only at the end); in the
// browser build it is the browser's. PedsHub Tools and the chat engine do the
// same (lib/chat/streamFetch.ts on the chat branch).
import { fetch as expoFetch } from "expo/fetch";
import { Platform } from "react-native";

import type { FetchLike } from "../api/client";

export const streamFetch: FetchLike = (url, init) =>
  Platform.OS === "web" ? globalThis.fetch(url, init) : (expoFetch as unknown as FetchLike)(url, init);

/** Decodes UTF-8 a chunk at a time, holding a multi-byte character split across chunks. */
export function utf8Decoder(): { decode: (bytes: Uint8Array, last?: boolean) => string } {
  if (typeof TextDecoder !== "undefined") {
    const decoder = new TextDecoder();
    return { decode: (bytes, last = false) => decoder.decode(bytes, { stream: !last }) };
  }
  let held = new Uint8Array(0);
  return {
    decode(bytes, last = false) {
      const all = new Uint8Array(held.length + bytes.length);
      all.set(held);
      all.set(bytes, held.length);
      // Keep an unfinished trailing sequence for the next chunk.
      let end = all.length;
      if (!last) {
        for (let back = 1; back <= 3 && back <= all.length; back += 1) {
          const b = all[all.length - back];
          if ((b & 0xc0) !== 0x80) {
            const need = b >= 0xf0 ? 4 : b >= 0xe0 ? 3 : b >= 0xc0 ? 2 : 1;
            if (need > back) end = all.length - back;
            break;
          }
        }
      }
      held = all.slice(end);
      return decodeUtf8(all.subarray(0, end));
    },
  };
}

function decodeUtf8(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; ) {
    const b = bytes[i];
    let code: number;
    let size: number;
    if (b < 0x80) {
      code = b;
      size = 1;
    } else if (b >= 0xf0) {
      code = ((b & 0x07) << 18) | ((bytes[i + 1] & 0x3f) << 12) | ((bytes[i + 2] & 0x3f) << 6) | (bytes[i + 3] & 0x3f);
      size = 4;
    } else if (b >= 0xe0) {
      code = ((b & 0x0f) << 12) | ((bytes[i + 1] & 0x3f) << 6) | (bytes[i + 2] & 0x3f);
      size = 3;
    } else {
      code = ((b & 0x1f) << 6) | (bytes[i + 1] & 0x3f);
      size = 2;
    }
    out += String.fromCodePoint(Number.isFinite(code) ? code : 0xfffd);
    i += size;
  }
  return out;
}
