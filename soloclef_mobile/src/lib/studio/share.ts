// Sharing a Studio output publicly (plan §2.8): a read-only snapshot link,
// expiring after 7 days, 30 days or never (the web's share-expiry.ts). The
// link then goes out through the phone's share sheet.

export const EXPIRY_CHOICES = ["7", "30", "never"] as const;
export type ExpiryChoice = (typeof EXPIRY_CHOICES)[number];
/** A new link expires after 7 days unless told otherwise. docs/limits.md, "Studio". */
export const DEFAULT_EXPIRY: ExpiryChoice = "7";

export type ExpiresInDays = 7 | 30 | null;

export function expiryPayload(choice: ExpiryChoice): { expires_in_days: ExpiresInDays } {
  if (choice === "never") return { expires_in_days: null };
  return { expires_in_days: choice === "30" ? 30 : 7 };
}

export function isExpiryChoice(value: string): value is ExpiryChoice {
  return (EXPIRY_CHOICES as readonly string[]).includes(value);
}

/** What a failed share says, by the server's answer (the web's shareFailureMessage). */
export function shareFailureWords(status: number | undefined, words: { not_ready: string; not_allowed: string; failed: string }): string {
  if (status === 400) return words.not_ready;
  if (status === 403) return words.not_allowed;
  return words.failed;
}
