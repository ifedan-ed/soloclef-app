// "3 days ago", coarse and never in the future: the web's relative-time.ts,
// through Intl.RelativeTimeFormat where the phone has it and plain English
// where it doesn't (the iPhone build's Hermes has none: seen on the
// simulator, 2026-10-10). Also the Notes rows' (features/notes/list/noteDetails.ts).
const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 365 * 24 * 3600],
  ["month", 30 * 24 * 3600],
  ["week", 7 * 24 * 3600],
  ["day", 24 * 3600],
  ["hour", 3600],
  ["minute", 60],
];

export function relativeTime(iso: string, now: Date = new Date(), locale?: string): string {
  const seconds = Math.max(0, (now.getTime() - new Date(iso).getTime()) / 1000);
  let format: { format: (value: number, unit: Intl.RelativeTimeFormatUnit) => string } | null = null;
  try {
    format = typeof Intl.RelativeTimeFormat === "function" ? new Intl.RelativeTimeFormat(locale, { numeric: "auto" }) : null;
  } catch {
    format = null;
  }
  for (const [unit, size] of UNITS) {
    if (seconds >= size) {
      const n = Math.floor(seconds / size);
      return format ? format.format(-n, unit) : `${n} ${unit}${n === 1 ? "" : "s"} ago`;
    }
  }
  return format ? format.format(0, "second") : "now";
}
