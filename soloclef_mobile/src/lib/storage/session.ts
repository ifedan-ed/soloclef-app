// This phone's session as lib/api/client.ts keeps it: the refresh token, the
// server it belongs to, and where its single sign-on's sign-out is, in the
// Keychain / Keystore.
//
// One key per server. The default server's session stays under
// "soloclef.session", where every install has always kept it: a phone that
// never changes server reads the same key, with nothing to move. Another
// server's session has a key of its own (sessionKey), so older JavaScript
// (an update rolled back, or the build's own bundle), which reads only
// "soloclef.session" and sends it to notes.danvics.com, never finds another
// server's session there. The key follows the server chosen now
// (lib/api/server.ts); a session is saved under its own server's key.
import type { SessionStore, StoredSession } from "../api/client";
import { isDefaultServer, serverHost, serverUrl } from "../api/server";
import { loadSecure, removeSecure, saveSecure } from "./secure";

export const SESSION_KEY = "soloclef.session";

/**
 * Where `server`'s session is kept: SESSION_KEY for the default server;
 * another's "soloclef.session.<host>", its port after "_"
 * ("soloclef.session.localhost_8443"), since SecureStore takes only letters,
 * digits, ".", "-" and "_" in a key.
 */
export function sessionKey(server: string = serverUrl()): string {
  if (isDefaultServer(server)) return SESSION_KEY;
  return `${SESSION_KEY}.${serverHost(server).replace(/:/g, "_")}`;
}

function isStoredSession(value: unknown): value is StoredSession {
  return typeof value === "object" && value !== null && typeof (value as StoredSession).refreshToken === "string" && !!(value as StoredSession).refreshToken;
}

export const secureSessionStore: SessionStore = {
  async load() {
    const raw = await loadSecure(sessionKey());
    if (!raw) return null;
    try {
      const parsed: unknown = JSON.parse(raw);
      return isStoredSession(parsed) ? parsed : null;
    } catch {
      return null;
    }
  },
  async save(session) {
    await saveSecure(sessionKey(session.server ?? serverUrl()), JSON.stringify(session));
  },
  async clear() {
    await removeSecure(sessionKey());
  },
};

/** A change of server: whatever is kept under `server`'s key goes before it is chosen (features/server/changeServer.ts). */
export function forgetSessionOf(server: string): Promise<void> {
  return removeSecure(sessionKey(server));
}
