// A server address as someone types it, made into the one form the app keeps:
// "https://<host>[:port]", the host in lower case, nothing after it. A bare
// host ("notes.example.org") is taken as https; a page's address
// ("https://notes.example.org/dashboard/") gives its server. Only https: the
// session and everything in the notebooks would otherwise cross the network
// readable (and iOS refuses plain http by itself). An IPv6 address in
// brackets and a host in non-Latin letters are not taken (the xn-- form is).

export type Address = { ok: true; url: string; host: string } | { ok: false; problem: string };

const SCHEME = /^([a-z][a-z0-9+.-]*):\/\//i;
const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;

export const NOT_AN_ADDRESS = "That isn't a server address. Enter it as notes.example.org.";

export function normaliseAddress(input: string): Address {
  let rest = input.trim();
  if (!rest) return { ok: false, problem: "Enter the server's address, such as notes.example.org." };
  if (/\s/.test(rest)) return { ok: false, problem: NOT_AN_ADDRESS };
  const scheme = SCHEME.exec(rest);
  if (scheme) {
    const name = scheme[1].toLowerCase();
    if (name === "http") return { ok: false, problem: "Use an https:// address: the app talks to servers over https only." };
    if (name !== "https") return { ok: false, problem: NOT_AN_ADDRESS };
    rest = rest.slice(scheme[0].length);
  }
  if (/^[^/?#\\]*@/.test(rest)) return { ok: false, problem: "Leave out any name and password: enter only the server's address." };
  if (!scheme && /^[a-z][a-z0-9+.-]*:(?!\d)/i.test(rest)) {
    // "mailto:…", "javascript:…": a scheme without "//", not a host with a port.
    return { ok: false, problem: NOT_AN_ADDRESS };
  }
  // The server is what comes before the path, the query or the fragment.
  const authority = rest.split(/[/?#\\]/, 1)[0];
  const at = /^([^:]+)(?::(\d{1,5}))?$/.exec(authority);
  if (!at) return { ok: false, problem: NOT_AN_ADDRESS };
  const host = at[1].toLowerCase().replace(/\.$/, "");
  if (!validHost(host)) return { ok: false, problem: NOT_AN_ADDRESS };
  const port = at[2] === undefined ? null : Number(at[2]);
  if (port !== null && (port < 1 || port > 65535)) return { ok: false, problem: NOT_AN_ADDRESS };
  const shown = port === null || port === 443 ? host : `${host}:${port}`;
  return { ok: true, url: `https://${shown}`, host: shown };
}

/**
 * A host the app can be set to, in its ASCII form: labels of letters, digits
 * and hyphens (1 to 63, no hyphen at either end, 253 in all) or a dotted IPv4
 * address with parts up to 255. lib/push/deepLinks.ts originOf holds a push's
 * server to it too, as does the backend that names itself in pushes
 * (app/push/server_origin.py, the same rules).
 */
export function validHost(host: string): boolean {
  if (!host || host.length > 253) return false;
  const ip = IPV4.exec(host);
  if (ip) return ip.slice(1).every((part) => Number(part) <= 255);
  if (/^\d+$/.test(host.replace(/\./g, ""))) return false;
  return host.split(".").every((label) => LABEL.test(label));
}
