// This phone's known-device token for each server (soloclef_api
// internal/knowndevice), in the Keychain / Keystore.
//
// The server hands the token over with every sign-in's answer and counts a
// password sign-in that brings it back apart from everyone else's tries: a
// stranger guessing the owner's password from elsewhere can then never hold
// the owner's own phone up (the server's smart lockout, 2026-11-28). The
// token signs nobody in and names nobody (a random device id and HMAC tags),
// so it is kept apart from the session: a sign-out, or a session the server
// ended, leaves it, and the next sign-in on this phone is a known device's.
//
// One key per server, as the session's (lib/storage/session.ts): a token
// only means something to the server that signed it, and is never sent to
// another. A change of server leaves the old server's under its own key.
import type { KnownDeviceStore } from "../api/client";
import { serverHost } from "../api/server";
import { loadSecure, saveSecure } from "./secure";

const KEY_PREFIX = "soloclef.known_device";

/**
 * Where `server`'s token is kept: "soloclef.known_device.<host>", its port
 * after "_" ("soloclef.known_device.localhost_8443"), since SecureStore takes
 * only letters, digits, ".", "-" and "_" in a key.
 */
export function knownDeviceKey(server: string): string {
  return `${KEY_PREFIX}.${serverHost(server).replace(/:/g, "_")}`;
}

export const secureKnownDeviceStore: KnownDeviceStore = {
  load: (server) => loadSecure(knownDeviceKey(server)),
  save: (server, token) => saveSecure(knownDeviceKey(server), token),
};
