// PKCE (RFC 7636, S256) for the SSO sign-in: the one-time code the browser
// sheet brings back is worth nothing without the verifier, which never
// leaves the app.
import * as Crypto from "expo-crypto";

export function base64url(bytes: Uint8Array): string {
  let s = "";
  bytes.forEach((b) => {
    s += String.fromCharCode(b);
  });
  return toBase64url(btoa(s));
}

export function toBase64url(base64: string): string {
  return base64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** 48 random bytes: a 64-character verifier, within RFC 7636's 43 to 128. docs/limits.md, "Sign-in". */
export const VERIFIER_BYTES = 48;

export async function makePkce(
  random: (n: number) => Uint8Array = (n) => Crypto.getRandomBytes(n),
  sha256Base64: (input: string) => Promise<string> = (input) =>
    Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, input, { encoding: Crypto.CryptoEncoding.BASE64 }),
): Promise<{ verifier: string; challenge: string }> {
  const verifier = base64url(random(VERIFIER_BYTES));
  return { verifier, challenge: toBase64url(await sha256Base64(verifier)) };
}
