// The calls a mail draft's card makes, and the shapes it reads: the web's
// (soloclef_web/features/mail-draft-confirm/api/mail-draft-api.ts and
// features/mail-drafts-waiting), over the same five routes
// (soloclef_api/internal/mailconfirm). openapi.json leaves their answers
// open, so each is read through zod here and a shape the server changes
// fails in this one place.
//
// None of these sends by itself. The confirmation is a POST because it
// issues something (a single-use go-ahead bound to the content shown); the
// send presents that go-ahead, the hash of what was shown and the unusual
// points the person ticked, and the server judges all three.
import { z } from "zod";

import { openEnum } from "../../lib/api/openEnum";

import { parsedAs } from "../../lib/api/answers";
import { backend } from "../../lib/api/instance";


const addressSchema = z.object({ name: z.string(), email: z.string() });
export type DraftAddress = z.infer<typeof addressSchema>;

// Open (lib/api/openEnum.ts): a status the server adds is drawn as plain words, never an error.
export const draftStatusSchema = openEnum("status", ["pending", "sending", "sent", "failed", "discarded", "superseded", "expired"]);
export type DraftStatus = z.infer<typeof draftStatusSchema>;

/** One stored draft, exactly as the server holds it: the message that would be sent. */
export const mailDraftSchema = z.object({
  id: z.string(),
  status: draftStatusSchema,
  account: z.object({ id: z.string(), label: z.string(), username: z.string() }),
  from: addressSchema,
  to: z.array(addressSchema),
  cc: z.array(addressSchema),
  bcc: z.array(addressSchema),
  subject: z.string(),
  body: z.string(),
  attachments: z.array(z.object({ name: z.string(), type: z.string(), size: z.number(), origin: z.string() })),
  reply_to: z.object({ subject: z.string(), from: z.string() }).nullable(),
  /** Recipients who were not on the message this replies to. */
  outside_thread: z.array(z.string()),
  created_at: z.string(),
  expires_at: z.string(),
  sent_at: z.string().nullable(),
  failure: z.string().nullable(),
  superseded_by: z.string().nullable(),
  /** Why a waiting draft cannot be sent now (a file of it changed or was removed). */
  blocked: z.string().nullable(),
  /**
   * The server's hash of the content shown: an edit names it, so an edit of a
   * draft that changed meanwhile is refused. Optional: a server without draft
   * editing does not send it, and the card then offers no Edit.
   */
  content_hash: z.string().optional(),
});
export type MailDraft = z.infer<typeof mailDraftSchema>;

/** Something about a send that is unusual for one person's own mail, ticked before Send. */
export const unusualSchema = z.object({
  code: z.string(),
  /** The server's own sentence, shown for a code the app does not word itself. */
  message: z.string(),
  count: z.number().optional(),
  addresses: z.array(z.string()).optional(),
  bytes: z.number().optional(),
  limit: z.number().optional(),
});
export type UnusualPoint = z.infer<typeof unusualSchema>;

/** A go-ahead for this exact content: single use, short lived, this person's. */
export const confirmationSchema = z.object({
  token: z.string().min(1),
  content_hash: z.string().min(1),
  expires_at: z.string(),
  unusual: z.array(unusualSchema),
});
export type SendConfirmation = z.infer<typeof confirmationSchema>;

export const mailDraftViewSchema = z.object({ draft: mailDraftSchema, confirmation: confirmationSchema.nullable() });
export type MailDraftView = z.infer<typeof mailDraftViewSchema>;

/** One line of the Drafts waiting list: enough to name and order it; the card fetches the rest. */
export const waitingDraftSchema = z.object({
  id: z.string(),
  status: draftStatusSchema,
  subject: z.string(),
  account_label: z.string(),
  created_at: z.string(),
  expires_at: z.string(),
});
export type WaitingDraft = z.infer<typeof waitingDraftSchema>;

export const waitingDraftsSchema = z.object({ drafts: z.array(waitingDraftSchema), more: z.boolean() });
export type WaitingDrafts = z.infer<typeof waitingDraftsSchema>;

/**
 * A person's edit of a draft (the web's DraftEdit): the whole of each
 * editable field as it should now be, and the positions of the files it
 * keeps (a draft can lose files, never gain them). `content_hash` is the
 * draft's as the editor was opened on it.
 */
export type DraftEdit = {
  content_hash: string;
  to: DraftAddress[];
  cc: DraftAddress[];
  bcc: DraftAddress[];
  subject: string;
  body: string;
  keep_attachments: number[];
};

const draft = (draftId: string) => ({ draft_id: draftId });

export const mailDraftsApi = {
  /** The drafts still waiting, newest first. */
  waiting: () => backend.getLoose("/api/v1/mail/drafts").then(parsedAs("GET /api/v1/mail/drafts", waitingDraftsSchema)),
  /** The stored draft and, while it can still be sent, a fresh go-ahead for it. */
  confirm: (draftId: string) => backend.postLoose("/api/v1/mail/drafts/{draft_id}/confirmation", draft(draftId)).then(parsedAs("POST /api/v1/mail/drafts/{draft_id}/confirmation", mailDraftViewSchema)),
  /** `acknowledged` is the unusual points the person ticked, by code. */
  send: (draftId: string, confirmation: SendConfirmation, acknowledged: string[]) =>
    backend
      .postLoose("/api/v1/mail/drafts/{draft_id}/send", draft(draftId), { confirmation: confirmation.token, content_hash: confirmation.content_hash, acknowledged })
      .then(parsedAs("POST /api/v1/mail/drafts/{draft_id}/send", mailDraftViewSchema)),
  /** Saves the edit; the answer is the edited draft with a new go-ahead for it. Sends nothing. */
  edit: (draftId: string, edit: DraftEdit) =>
    backend.postLoose("/api/v1/mail/drafts/{draft_id}/edit", draft(draftId), edit).then(parsedAs("POST /api/v1/mail/drafts/{draft_id}/edit", mailDraftViewSchema)),
  discard: (draftId: string) => backend.postLoose("/api/v1/mail/drafts/{draft_id}/discard", draft(draftId)).then(parsedAs("POST /api/v1/mail/drafts/{draft_id}/discard", mailDraftViewSchema)),
};
