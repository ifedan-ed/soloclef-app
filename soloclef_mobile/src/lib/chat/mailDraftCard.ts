// What a finished draft_email call carries (soloclef_assistant/mailtools,
// DraftCard): the draft's id and nothing else. Not the recipients, not the
// body: the card fetches those from the server (features/mailDrafts), so a
// saved or shared chat holds no message content and what is shown is the
// stored draft, never what the model passed in. The website's
// features/mail-draft-confirm/lib/draft-card-payload.ts reads the same.

/** The assistant's one mail-writing tool. It drafts; it cannot send. */
export const DRAFT_EMAIL_TOOL = "draft_email";

// The server's draft ids are UUIDs; anything else is not one of ours.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The draft's id for a tool result, or null: a call still running, one that
 * failed, or a shape from another version (the web's schema is strict, so a
 * payload with any other field is not one either). Null keeps the call a
 * step in the turn's trace.
 */
export function draftIdOf(result: unknown): string | null {
  if (typeof result !== "object" || result === null || Array.isArray(result)) return null;
  const r = result as Record<string, unknown>;
  if (Object.keys(r).length !== 2 || r.status !== "drafted" || typeof r.draft_id !== "string" || !UUID.test(r.draft_id)) return null;
  return r.draft_id;
}
