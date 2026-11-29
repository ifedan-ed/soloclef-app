// Every cached answer is filed under the account (plan §3.3), so signing in
// as someone else never shows the last one's data, even for a moment. There
// is nothing under it: everything an account has is its own (the server
// has no workspaces).
export type AccountKey = readonly ["acct", string];

export const accountKey = (accountId: string, ...rest: (string | number)[]) => ["acct", accountId, ...rest] as const;

/** Who is signed in: the one key not under an account (it says which account). */
export const ME_KEY = ["me"] as const;
