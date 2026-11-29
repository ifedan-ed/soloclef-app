// A person's avatar when they have no picture: their initials on a colour
// picked from their email, the web's own rule (lib/user-avatar.ts),
// so the same person looks the same on the phone and the website.
// tests/user-avatar-web.test.ts runs the web's file against this one.
const USER_AVATAR_COLORS = [
  "#6366f1",
  "#8b5cf6",
  "#a855f7",
  "#d946ef",
  "#ec4899",
  "#f43f5e",
  "#ef4444",
  "#f97316",
  "#eab308",
  "#84cc16",
  "#22c55e",
  "#14b8a6",
  "#06b6d4",
  "#0ea5e9",
  "#3b82f6",
];

export function userAvatarColor(email: string): string {
  let hash = 0;
  for (let i = 0; i < email.length; i++) {
    hash = email.charCodeAt(i) + ((hash << 5) - hash);
  }
  return USER_AVATAR_COLORS[Math.abs(hash) % USER_AVATAR_COLORS.length];
}

export function userInitials(email: string): string {
  const name = email.split("@")[0];
  const parts = name.split(/[._-]/);
  if (parts.length >= 2 && parts[0]?.[0] && parts[1]?.[0]) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
}

/** What to call someone: their display name, else the part of their email before the @ (the web's rule). */
export function displayNameOf(user: { display_name?: string | null; email: string }): string {
  return user.display_name || user.email.split("@")[0];
}
