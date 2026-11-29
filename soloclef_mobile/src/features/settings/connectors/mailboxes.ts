// The Mail connector's one list (the website's Mail card): IMAP mailboxes,
// Microsoft's (an IMAP mailbox signed in through Microsoft) and JMAP
// mailboxes come from two routes, and a person sees one list of mailboxes
// with the kind as a small tag. Pure, so the screen and the tests read the
// same rules.
import { relativeDate } from "../../../lib/format/dates";
import { normaliseAddress } from "../../server/address";
import type { EmailAccount, JmapAccount } from "../api";

export type MailboxKind = "jmap" | "imap" | "microsoft";

export const MAILBOX_KIND_LABEL: Record<MailboxKind, string> = { jmap: "JMAP", imap: "IMAP", microsoft: "Microsoft" };

/** One row of the Mail screen, whichever route it came from. */
export type Mailbox = {
  /** Unique across both lists: the two routes' ids are separate spaces. */
  key: string;
  id: string;
  kind: MailboxKind;
  label: string;
  /** The sign-in address, the line a person recognises the mailbox by. */
  address: string;
  /** Where it connects: the JMAP server's host, or IMAP host:port. Null for Microsoft. */
  server: string | null;
  needsReconnect: boolean;
  lastTestedAt: string | null;
  lastTestError: string | null;
  createdAt: string | null;
};

/** The host of an https address, or the address itself when it is not a URL (it is shown, never used). */
function hostOf(serverUrl: string): string {
  const match = /^https?:\/\/([^/?#]+)/i.exec(serverUrl.trim());
  return match ? match[1] : serverUrl;
}

export function fromImap(account: EmailAccount): Mailbox {
  const microsoft = account.auth === "microsoft";
  return {
    key: `imap:${account.id}`,
    id: account.id,
    kind: microsoft ? "microsoft" : "imap",
    label: account.label,
    address: account.username,
    server: microsoft ? null : `${account.host}:${account.port}`,
    needsReconnect: account.needs_reconnect === true,
    lastTestedAt: account.last_tested_at ?? null,
    lastTestError: account.last_test_error ?? null,
    createdAt: account.created_at ?? null,
  };
}

export function fromJmap(account: JmapAccount): Mailbox {
  return {
    key: `jmap:${account.id}`,
    id: account.id,
    kind: "jmap",
    label: account.label,
    address: account.username,
    server: hostOf(account.server_url),
    needsReconnect: account.needs_reconnect,
    lastTestedAt: account.last_tested_at ?? null,
    lastTestError: account.last_test_error ?? null,
    createdAt: account.created_at ?? null,
  };
}

/**
 * Both lists as one, oldest first (each route already lists its own oldest
 * first; a mailbox with no date keeps its place after the dated ones), so a
 * newly added mailbox lands at the end, as on the website.
 */
export function mailboxes(imap: readonly EmailAccount[], jmap: readonly JmapAccount[]): Mailbox[] {
  const all = [...imap.map(fromImap), ...jmap.map(fromJmap)];
  const time = (m: Mailbox) => (m.createdAt ? Date.parse(m.createdAt) : Number.POSITIVE_INFINITY);
  // A stable sort: equal dates keep the order the routes gave.
  return all.map((m, i) => [m, i] as const).sort((a, b) => time(a[0]) - time(b[0]) || a[1] - b[1]).map(([m]) => m);
}

/** The line under a mailbox: reconnect first, then its last test, else nothing. */
export function mailboxStatus(mailbox: Mailbox, now = Date.now()): { text: string; tone: "muted" | "danger" | "warning" | "success" } | null {
  if (mailbox.needsReconnect) return { text: mailbox.kind === "microsoft" ? "Sign in to Microsoft again" : "Sign-in refused · add it again with a new app password", tone: "warning" };
  if (!mailbox.lastTestedAt) return null;
  if (mailbox.lastTestError) return { text: mailbox.lastTestError, tone: "danger" };
  return { text: `Working · ${relativeDate(mailbox.lastTestedAt, now)}`, tone: "success" };
}

/** The Mail card's line on the Connectors screen. */
export function mailCount(count: number): string | undefined {
  if (!count) return undefined;
  return count === 1 ? "1 mailbox" : `${count} mailboxes`;
}

// ------------------------------------------------------------ adding one

export const IMAP_DEFAULT_PORT = "993";

export type ImapForm = { label: string; host: string; port: string; use_tls: boolean; username: string; app_password: string };
export type JmapForm = { label: string; server_url: string; username: string; app_password: string };

/** The IMAP add body, or null while a required field is missing or the port is not one. */
export function imapPayload(form: ImapForm) {
  const port = Number.parseInt(form.port, 10);
  if (!form.host.trim() || !form.username.trim() || !form.app_password.trim()) return null;
  if (!Number.isFinite(port) || port < 1 || port > 65535) return null;
  return { label: form.label.trim() || form.username.trim(), host: form.host.trim(), port, use_tls: form.use_tls, username: form.username.trim(), app_password: form.app_password };
}

/** Said under the server box while what is typed there is not an https server address. */
export const JMAP_SERVER_PROBLEM = "Enter the mail server's https address, such as mail.example.org.";

/**
 * A typed JMAP server address as the https origin the server takes, or null
 * when it is not one. Any address on the mail server will do (its bare host,
 * its web mail page, its session URL): the server looks for the session at
 * /.well-known/jmap on that origin. A bare host gets https:// because https
 * is the only scheme the server accepts, which fills in the one possible
 * answer rather than guessing a server. The website's form reads the address
 * the same way (soloclef_web/features/mail-connect/lib/mailboxes.ts,
 * normalizedServerUrl), so "mail.example.org" connects from both.
 *
 * The host must be dotted: a single label never names a public mail server,
 * which is all the server will connect to.
 */
export function jmapServerAddress(typed: string): string | null {
  const address = normaliseAddress(typed);
  if (!address.ok || !address.host.includes(".")) return null;
  return address.url;
}

/**
 * The JMAP add body, or null while incomplete or while the server address is
 * not one (jmapServerAddress). Nothing here guesses a server from the email
 * address: the person types the one their provider gives.
 */
export function jmapPayload(form: JmapForm) {
  const serverUrl = jmapServerAddress(form.server_url);
  if (!form.username.trim() || !form.app_password.trim() || serverUrl === null) return null;
  const label = form.label.trim();
  return { ...(label ? { label } : {}), server_url: serverUrl, username: form.username.trim(), app_password: form.app_password };
}
