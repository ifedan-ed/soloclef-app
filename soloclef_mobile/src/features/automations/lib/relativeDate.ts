// Dates as the web shows them on the automations pages (lib/format-date.ts):
// "Just now", "15 minutes ago", "2 days ago", "Jan 15"; and for a trigger's
// next fire, "in 15m", "Today, 2:30 PM", "Tomorrow, 2:30 PM", "in 3d". Written
// without date-fns; tests/automations-web.test.ts runs the web's own
// file beside this one on the same moments.

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

function monthDay(date: Date): string {
  return `${MONTHS[date.getMonth()]} ${date.getDate()}`;
}

/** "2:30 PM" (the web's date-fns "h:mm a"). */
export function clockTime(date: Date): string {
  const h = date.getHours();
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(date.getMinutes()).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

/** date-fns' differenceInMinutes: whole minutes, toward zero. */
const minutesBetween = (later: Date, earlier: Date) => Math.trunc((later.getTime() - earlier.getTime()) / 60_000);

/**
 * date-fns' differenceInDays: full days between the two, by calendar day and
 * then one fewer when the later moment's time of day is earlier than the
 * other's (so 23 hours apart across midnight is 0 days).
 */
function daysBetween(later: Date, earlier: Date): number {
  const sign = later.getTime() < earlier.getTime() ? -1 : 1;
  const [a, b] = sign === 1 ? [later, earlier] : [earlier, later];
  const calendarDays = Math.round((Date.UTC(a.getFullYear(), a.getMonth(), a.getDate()) - Date.UTC(b.getFullYear(), b.getMonth(), b.getDate())) / 86_400_000);
  const aTime = a.getHours() * 3_600_000 + a.getMinutes() * 60_000 + a.getSeconds() * 1000 + a.getMilliseconds();
  const bTime = b.getHours() * 3_600_000 + b.getMinutes() * 60_000 + b.getSeconds() * 1000 + b.getMilliseconds();
  const full = calendarDays - (aTime < bTime ? 1 : 0);
  return sign * Math.max(0, full);
}

export function formatRelativeDate(dateString: string, now: Date = new Date()): string {
  const date = new Date(dateString);
  const minutesAgo = Math.max(0, minutesBetween(now, date));
  const hoursAgo = Math.floor(minutesAgo / 60);
  const daysAgo = Math.floor(hoursAgo / 24);
  if (minutesAgo < 1) return "Just now";
  if (minutesAgo < 60) return `${minutesAgo} minute${minutesAgo === 1 ? "" : "s"} ago`;
  if (hoursAgo < 24) return `${hoursAgo} hour${hoursAgo === 1 ? "" : "s"} ago`;
  if (daysAgo < 7) return `${daysAgo} day${daysAgo === 1 ? "" : "s"} ago`;
  if (date.getFullYear() === now.getFullYear()) return monthDay(date);
  return `${monthDay(date)}, ${date.getFullYear()}`;
}

export function formatRelativeFutureDate(dateString: string, now: Date = new Date()): string {
  const date = new Date(dateString);
  const minutesAhead = minutesBetween(date, now);
  const daysAhead = daysBetween(date, now);
  if (minutesAhead <= 0) return formatRelativeDate(dateString, now);
  if (minutesAhead < 60) return `in ${minutesAhead}m`;
  if (sameDay(date, now)) return `Today, ${clockTime(date)}`;
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  if (sameDay(date, tomorrow)) return `Tomorrow, ${clockTime(date)}`;
  if (daysAhead < 7) return `in ${daysAhead}d`;
  if (date.getFullYear() === now.getFullYear()) return `${monthDay(date)}, ${clockTime(date)}`;
  return `${monthDay(date)}, ${date.getFullYear()}`;
}

/** A moment in full, for a row's long label ("Mon 12 Oct 2026, 9:00 AM" in the phone's locale). */
export function fullDate(dateString: string): string {
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return dateString;
  try {
    return date.toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
  } catch {
    return date.toISOString();
  }
}
