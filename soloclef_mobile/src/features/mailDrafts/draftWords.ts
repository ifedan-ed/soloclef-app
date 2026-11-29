// What a mail draft's card says, worked out apart from the card so it can be
// tested without a screen: the words for each state, each unusual point and
// each refusal of a send. The sentences are the web card's (soloclef_web
// messages/en.json, "mail_draft"), so a draft reads the same on both.
import { ApiError } from "../../lib/api/errors";
import { known, plainWords } from "../../lib/api/openEnum";
import type { DraftStatus, UnusualPoint } from "./mailDraftsApi";

/** The card's heading and the line under it, for each state of a draft. */
export const STATUS_WORDS: Record<DraftStatus, { title: string; subtitle: string }> = {
  pending: { title: "Email draft", subtitle: "Not sent. Only you can send it." },
  sending: { title: "Sending email", subtitle: "Sending…" },
  sent: { title: "Email sent", subtitle: "Sent." },
  failed: { title: "Email not sent", subtitle: "The mail server didn't accept it." },
  discarded: { title: "Draft discarded", subtitle: "Nothing was sent." },
  superseded: { title: "Draft replaced", subtitle: "Replaced by a newer draft. Nothing was sent." },
  expired: { title: "Draft expired", subtitle: "It can no longer be sent. Ask for a new draft if you still want it." },
};

/** The card's words for a draft's status; one this build has no words for is its name in plain words, saying nothing more. */
export function statusWords(status: string): { title: string; subtitle: string } {
  return known(STATUS_WORDS, status) ?? { title: plainWords(status), subtitle: "" };
}

/** A file's size: whole kilobytes under a megabyte (never "0.0 MB"), one decimal of megabytes above. */
export function fileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.ceil(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** One unusual point in the card's words, or the server's own sentence for a code the app does not know. */
export function unusualSentence(point: UnusualPoint): string {
  const addresses = (point.addresses ?? []).join(", ");
  switch (point.code) {
    case "many_recipients":
      return `It goes to ${point.count ?? 0} recipients. More than ${point.limit ?? 0} at once is unusual for your own mail.`;
    case "many_sends":
      return `You've sent ${point.count ?? 0} emails from here in the past hour. More than ${point.limit ?? 0} in an hour is unusual.`;
    case "new_recipients":
      return `${(point.addresses?.length ?? 0) === 1 ? "You've never emailed this address" : "You've never emailed these addresses"} from this mailbox: ${addresses}`;
    case "recipients_unchecked":
      return `Your mailbox couldn't be checked for whether you've emailed these addresses before: ${addresses}`;
    case "large_attachments":
      return `Its attachments are ${fileSize(point.bytes ?? 0)} together, enough that some mail servers may refuse it.`;
    default:
      return point.message;
  }
}

/**
 * What the card does after a send the server refused, by the refusal's code
 * (the web's lib/send-refusal.ts). Every path ends with the person looking
 * at the draft again; none sends by itself.
 *
 *   reconfirm  fetch the draft and a new go-ahead; the person checks and presses Send again
 *   refresh    fetch the draft to show its real state; Send only if the server issues a go-ahead
 *   stay       keep the card as it is and say why
 */
export type SendRefusal = { next: "reconfirm" | "refresh" | "stay"; message: string };

export function sendRefusal(error: unknown): SendRefusal {
  if (!(error instanceof ApiError)) return { next: "stay", message: "Couldn't send the email. Nothing was sent; try again." };
  if (error.status === 404) return { next: "refresh", message: "This draft no longer exists." };
  switch (error.code) {
    case "draft_changed":
      return { next: "reconfirm", message: "The draft changed since it was shown. Check it again before sending." };
    case "confirmation_expired":
      return { next: "reconfirm", message: "This confirmation expired. Check the draft again, then press Send." };
    case "confirmation_spent":
      return { next: "reconfirm", message: "That confirmation was already used. Check the draft again before sending." };
    case "draft_not_pending":
      return { next: "refresh", message: "This draft can no longer be sent from here." };
    case "unusual_not_confirmed":
      return { next: "reconfirm", message: "This email needs your extra confirmation. Tick each point below, then send." };
    case "unusual_changed":
      return { next: "reconfirm", message: "Something about this send became unusual after the draft was shown. Check it again below." };
    case "send_failed":
      // The server's own sentence: only it knows what the mail server said.
      return { next: "refresh", message: `The email wasn't sent. ${error.message}` };
    default:
      return { next: "stay", message: "Couldn't send the email. Nothing was sent; try again." };
  }
}

/**
 * What the card does after an edit the server refused, by the refusal's code
 * (the web's lib/edit-refusal.ts, with its words from messages/en.json).
 * Nothing is ever saved over a draft that changed underneath the editor
 * without the person being told.
 *
 *   stay    keep the editor and the person's text, and say what is wrong with it
 *   rebase  the draft changed meanwhile: show it as it is now, keep the person's
 *           text in the editor and say so; saving again is their choice, made knowing
 *   close   the draft can no longer be edited: close the editor and show what it is
 */
export type EditRefusal = { next: "stay" | "rebase" | "close"; message: string };

const NOT_SAVED = "Your changes weren't saved.";

export function editRefusal(error: unknown): EditRefusal {
  if (!(error instanceof ApiError)) return { next: "stay", message: "Couldn't save your changes. Try again." };
  if (error.status === 404) return { next: "close", message: "This draft no longer exists." };
  switch (error.code) {
    case "draft_invalid":
      // The server's own sentence: it names the field and the address.
      return { next: "stay", message: `${NOT_SAVED} ${error.message}` };
    case "draft_edit_conflict":
      return {
        next: "rebase",
        message: "This draft changed while you were editing it, so your changes weren't saved. Your text is still below: save again to replace the newer version, or cancel to see it.",
      };
    case "draft_replaced":
      return { next: "close", message: "The chat replaced this draft with a newer one, so your changes weren't saved." };
    case "draft_not_pending":
      return { next: "close", message: "This draft can no longer be edited, so your changes weren't saved." };
    default:
      return { next: "stay", message: "Couldn't save your changes. Try again." };
  }
}
