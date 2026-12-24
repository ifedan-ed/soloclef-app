// Report an issue (plan §2.9): a mail to the site's owner with what the
// person typed and what the app knows (the web's lib/brand/report.ts does
// the same from an error toast). The app's version and update, the phone,
// how live data reaches it (the change stream, or polling and why, the why
// only when it is one of the app's own fixed words), and the last error's id or class,
// never its message: nothing the person typed or read travels unless they
// write it themselves.
import { APP_NAME, REPORT_NAME } from "../../lib/appName/appName";
import type { LastError } from "../../lib/errors/lastError";
import { REASON_BACKGROUND, REASON_ENDED, REASON_NO_CONNECTION, REASON_NOT_STREAM, REASON_REFUSED, REASON_SIGNED_OUT, REASON_SILENT } from "../../lib/live/eventStream";
import type { LiveConnection } from "../../lib/live/types";

/**
 * Where a report goes: only the address the chosen server publishes (its
 * GET /api/v1/support-contact). The app has none of its own to fall back on.
 */
export type SupportAddress = { kind: "known"; email: string } | { kind: "asking" } | { kind: "none" } | { kind: "unknown" };

/** The report's To line, said plainly when there is no address to show. */
export function supportLine(support: SupportAddress, host: string): string {
  switch (support.kind) {
    case "known":
      return `To: ${support.email}`;
    case "asking":
      return `To: asking ${host} for its address…`;
    case "none":
      return `${host} publishes no address for reports. Write to whoever runs it, or copy the report.`;
    case "unknown":
      return `Couldn't ask ${host} for its address for reports. Write to whoever runs it, or copy the report.`;
  }
}

/** How live data reaches the phone now (lib/live/current.ts): the change stream's connection. */
export type LiveFact = LiveConnection;

export type ReportFacts = {
  version: string;
  updateId: string | null;
  device: string;
  os: string;
  locale: string;
  /** None: the line is left out. */
  live?: LiveFact | null;
  lastError: LastError | null;
  now: Date;
};

/**
 * Why the stream isn't connected, as the app words it (lib/live/eventStream.ts):
 * these travel as they are, and "the server answered 502" with only its
 * number. Any other text is left out, so nothing a server wrote ends up in a mail.
 */
const LIVE_REASONS: readonly string[] = [REASON_BACKGROUND, REASON_REFUSED, REASON_SIGNED_OUT, REASON_NO_CONNECTION, REASON_SILENT, REASON_ENDED, REASON_NOT_STREAM];

/**
 * The report's live-data line: "Live data: stream (connected)", or, while the
 * screens poll, "Live data: polling (stream offline: no connection)".
 */
export function liveLine(live: LiveFact): string {
  if (live.status === "connected") return "Live data: stream (connected)";
  const reason = live.reason ?? "";
  const said = LIVE_REASONS.includes(reason) || /^the server answered \d{3}$/.test(reason) ? `: ${reason}` : "";
  return `Live data: polling (stream ${live.status}${said})`;
}

export function reportSubject(brand = REPORT_NAME): string {
  return `${brand}: problem report from the app`;
}

/** The lines the app adds under what the person wrote. */
export function reportFacts(f: ReportFacts): string[] {
  const error = !f.lastError
    ? "none noted"
    : f.lastError.kind === "api"
      ? `request ${f.lastError.requestId ?? "without an id"}, status ${f.lastError.status}${f.lastError.code ? ` (${f.lastError.code})` : ""}, at ${new Date(f.lastError.at).toISOString()}`
      : f.lastError.kind === "contract"
        ? `unreadable answer from ${f.lastError.route} (${f.lastError.where}), at ${new Date(f.lastError.at).toISOString()}`
        : `${f.lastError.name} on ${f.lastError.route}, at ${new Date(f.lastError.at).toISOString()}`;
  return [
    `App: ${APP_NAME} ${f.version}${f.updateId ? ` (update ${f.updateId})` : " (no update applied)"}`,
    `Device: ${f.device}, ${f.os}`,
    `Language: ${f.locale}`,
    ...(f.live ? [liveLine(f.live)] : []),
    `Last error: ${error}`,
    `Time: ${f.now.toISOString()}`,
  ];
}

export function reportBody(description: string, facts: ReportFacts): string {
  const said = description.trim() || "(describe what happened)";
  return [said, "", "---", ...reportFacts(facts)].join("\n");
}

/** A mailto: link with the report written out, for a phone without the mail composer (the web's rule: "+" becomes %20). */
export function reportMailto(to: string, subject: string, body: string): string {
  const params = new URLSearchParams({ subject, body });
  return `mailto:${to}?${params.toString().replace(/\+/g, "%20")}`;
}

const PLAIN_EMAIL = /^[^@\s<>"',;:?&]+@[^@\s<>"',;:?&]+\.[^@\s<>"',;:?&]+$/;

/** A single plain address from /support-contact's body, or null (the web's parseSupportEmail). */
export function parseSupportEmail(body: unknown): string | null {
  if (!body || typeof body !== "object") return null;
  const email = (body as { email?: unknown }).email;
  if (typeof email !== "string") return null;
  const trimmed = email.trim();
  return trimmed.length <= 254 && PLAIN_EMAIL.test(trimmed) ? trimmed : null;
}
