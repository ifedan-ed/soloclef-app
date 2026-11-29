// Where a tapped push opens. A push carries `data: {kind, path, v}`, the same
// whether Apple delivered it straight from the server (an iPhone) or Expo
// relayed it (Android): both put it under the payload's "body", which
// expo-notifications hands over as content.data (native.ts). `path`
// is one of this app's routes. Only the routes below are followed, so a push
// can never send the app somewhere it has no screen for; anything else opens
// the Inbox. (An older server also sent `ws`, the workspace a push belonged
// to; there are no workspaces any more, so it is read past.) One kind opens
// no route: "update" ("Soloclef 1.2.0 is out", which the server sends an
// iPhone on an older version) opens the App Store listing, the app's own
// address (lib/appStore), never one the push carries.
//
// A push also names the server that sent it, `server`: the origin of the
// address phones are set to (the server's public address, as
// soloclef_notify/delivery sends it: "https://host[:port]", the host in
// ASCII, lower case, no trailing dot, no default port, no path; left out
// when the server has none the app could be set to). A server the app was
// set to before can still hold this phone's push token (it could not be
// reached to remove it when the server was changed) and keep pushing: such a
// push is ignored, neither shown as a toast nor followed, since its path
// means nothing on the server chosen now (pushIsFrom). A push without
// `server` (a server older than the rule) is taken as before.
import { z } from "zod";

import { validHost } from "../../features/server/address";

const ALLOWED: readonly RegExp[] = [
  /^\/inbox(\?tab=(all|unread))?$/,
  /^\/notebook\/\d+(\?pane=(chat|sources|studio))?$/,
  /^\/automation\/\d+$/,
  /^\/automation\/\d+\/runs\/\d+$/,
  // Drafts waiting: a waiting mail draft's push (soloclef_notify's phoneDraftsPath).
  /^\/mail\/drafts$/,
];

export const PUSH_FALLBACK = "/inbox";

/** The route to open for a push's path: the path itself when it is one the app follows, otherwise the Inbox. */
export function pushHref(path: unknown): string {
  if (typeof path !== "string") return PUSH_FALLBACK;
  const value = path.trim();
  return ALLOWED.some((re) => re.test(value)) ? value : PUSH_FALLBACK;
}

// zod drops keys it does not name, so an older server's `ws` is read past.
const pushData = z.object({
  kind: z.string().optional(),
  path: z.string().optional(),
  v: z.number().optional(),
});

export type PushData = z.infer<typeof pushData>;

/** The `data` of a notification the system handed the app, or null when it is not one of ours. */
export function pushDataOf(data: unknown): PushData | null {
  const parsed = pushData.safeParse(data);
  return parsed.success ? parsed.data : null;
}

/** What a tap does: a route of the app to open, or the App Store listing. */
export type PushTarget = { href: string } | { appStore: true };

/** The push kind whose tap opens the App Store (soloclef_notify's pushpolicy.Update). */
export const UPDATE_KIND = "update";

/** What a tap does: the App Store for an update, otherwise the route to open. */
export function pushTarget(data: unknown): PushTarget {
  const parsed = pushDataOf(data);
  if (parsed?.kind === UPDATE_KIND) return { appStore: true };
  return { href: pushHref(parsed?.path) };
}

const DEFAULT_PORT: Record<string, number> = { http: 80, https: 443 };

/**
 * `value` as an origin, the way the app compares servers, and the form the
 * backend names itself in (app/push/server_origin.py origin_of, which this
 * agrees with): "scheme://host[:port]" as a browser's URL.origin gives it,
 * the host in ASCII (an international name in its xn-- form, asciiHost), in
 * lower case, without a trailing dot; the scheme's own port (443, 80), a name
 * and password, the path, query and fragment left out. Null when it is not
 * an http(s) address, or its host is not one the app could be set to
 * (features/server/address.ts validHost: no IPv6 address, no underscore, no
 * port 0 or above 65535).
 */
export function originOf(value: string): string | null {
  const m = /^(https?):\/\/([^/?#\\]*)/i.exec(value.trim());
  if (!m) return null;
  const scheme = m[1].toLowerCase();
  const authority = m[2].slice(m[2].lastIndexOf("@") + 1);
  // An IPv6 address ("[::1]") or a port that is not a number is no match.
  const at = /^([^:[\]]*)(?::(\d*))?$/.exec(authority);
  if (!at) return null;
  const host = asciiHost(at[1]);
  const port = at[2] ? Number(at[2]) : null;
  if (!host || port === 0 || (port !== null && port > 65535)) return null;
  return `${scheme}://${host}${port === null || port === DEFAULT_PORT[scheme] ? "" : `:${port}`}`;
}

// UTS #46, as browsers map a host before it is put in ASCII: the ideographic
// full stops are dots, and these code points are dropped (soft hyphen,
// joiners that join nothing visible, variation selectors).
const UTS46_DOTS = /[\u3002\uFF0E\uFF61]/g;
const UTS46_IGNORED = /[\u00AD\u034F\u180B-\u180D\u180F\u200B\u2060\u2064\uFE00-\uFE0F\uFEFF]|\uDB40[\uDD00-\uDDEF]|\uD82F[\uDCA0-\uDCA3]/g;
// What a label may hold once mapped: letters, marks and digits, hyphens, and the few other characters
// IDNA 2008 takes in a name (the Catalan middle dot of "col·legi", the Greek keraia, the Hebrew geresh
// and gershayim, the Tibetan tsheg, the katakana middle dot).
const UTS46_LABEL = /^[\p{L}\p{M}\p{N}\u00B7\u0375\u05F3\u05F4\u0F0B\u30FB-]+$/u;

/**
 * The host as the backend and a browser write it: in lower case, one trailing
 * dot dropped, and a label that is not ASCII mapped as UTS #46 maps nearly
 * every name (NFKC, then lower case one character at a time; NFC) and put in
 * its xn-- form (Punycode, RFC 3492): "Bücher.Example." is
 * "xn--bcher-kva.example", "faß.de" "xn--fa-hia.de" (non-transitional, as
 * browsers and the backend's idna). A name with anything else in it (a space,
 * a symbol, an emoji) is no host here, as it names nothing in the backend's
 * pushes either. Null when the result is not a host the app could be set to.
 */
export function asciiHost(raw: string): string | null {
  let host = raw.toLowerCase();
  // Anything but printable ASCII (a space too) goes through the mapping, which refuses what it can't take.
  if (/[^\x21-\x7e]/.test(raw)) {
    const mapped = Array.from(raw, mapChar)
      .join("")
      .normalize("NFC")
      .replace(UTS46_DOTS, ".")
      .replace(UTS46_IGNORED, "");
    const labels = mapped.split(".").map((label) => (/^[\x21-\x7e]*$/.test(label) ? label : UTS46_LABEL.test(label) ? `xn--${punycode(label)}` : null));
    if (labels.includes(null)) return null;
    host = labels.join(".");
  }
  host = host.replace(/\.$/, "");
  return validHost(host) ? host : null;
}

/**
 * One character as UTS #46 maps it, nearly: its compatibility form (NFKC),
 * case-folded. "ß" and "ς" stay as they are (non-transitional, as browsers
 * and the backend's idna keep them), though a "ς" that only NFKC makes (a
 * mathematical final sigma) folds to "σ" as UTS #46 has it.
 */
function mapChar(c: string): string {
  return c === "ß" || c === "ς" ? c : Array.from(c.normalize("NFKC"), fold).join("");
}

/**
 * One character case-folded: lower case of its upper case (so "ᾀ" is "ἀι",
 * as Unicode's full case folding has it, and the capital sharp s "ß", as
 * UTS #46 has mapped it since Unicode 15.1 and the backend's idna does),
 * except where UTS #46 keeps or maps a letter otherwise: the dotless "ı"
 * stays, and Cherokee folds to its capitals.
 */
function fold(c: string): string {
  const code = c.codePointAt(0) ?? 0;
  if (code === 0x131) return c;
  if (code >= 0x13a0 && code <= 0x13f5) return c;
  if (code >= 0x13f8 && code <= 0x13fd) return String.fromCodePoint(code - 8);
  if (code >= 0xab70 && code <= 0xabbf) return String.fromCodePoint(code - 0xab70 + 0x13a0);
  return c.toUpperCase().toLowerCase();
}

/** RFC 3492's encoding of one label (what follows "xn--"). */
function punycode(label: string): string {
  const BASE = 36;
  const TMIN = 1;
  const TMAX = 26;
  const codes = Array.from(label, (c) => c.codePointAt(0) ?? 0);
  const digit = (d: number) => String.fromCharCode(d < 26 ? d + 97 : d + 22);
  const adapt = (delta: number, points: number, first: boolean) => {
    let d = first ? Math.floor(delta / 700) : delta >> 1;
    d += Math.floor(d / points);
    let k = 0;
    for (; d > ((BASE - TMIN) * TMAX) >> 1; k += BASE) d = Math.floor(d / (BASE - TMIN));
    return k + Math.floor(((BASE - TMIN + 1) * d) / (d + 38));
  };
  let output = codes.filter((c) => c < 0x80).map((c) => String.fromCharCode(c)).join("");
  const basic = output.length;
  if (basic) output += "-";
  let n = 128;
  let delta = 0;
  let bias = 72;
  for (let handled = basic; handled < codes.length; delta += 1, n += 1) {
    const next = Math.min(...codes.filter((c) => c >= n));
    delta += (next - n) * (handled + 1);
    n = next;
    for (const c of codes) {
      if (c < n) delta += 1;
      if (c !== n) continue;
      let q = delta;
      for (let k = BASE; ; k += BASE) {
        const t = k <= bias ? TMIN : k >= bias + TMAX ? TMAX : k - bias;
        if (q < t) break;
        output += digit(t + ((q - t) % (BASE - t)));
        q = Math.floor((q - t) / (BASE - t));
      }
      output += digit(q);
      bias = adapt(delta, handled + 1, handled === basic);
      delta = 0;
      handled += 1;
    }
  }
  return output;
}

/**
 * Whether a push belongs to `server`, the server the app is set to now: yes
 * when it names none (`server` absent or null: a server older than the rule),
 * otherwise only when the origin it names is that server's. One that names
 * something that is not an address is no one's here.
 */
export function pushIsFrom(data: unknown, server: string): boolean {
  if (!data || typeof data !== "object") return true;
  const named = (data as { server?: unknown }).server;
  if (named === undefined || named === null) return true;
  if (typeof named !== "string") return false;
  const theirs = originOf(named);
  return theirs !== null && theirs === originOf(server);
}
