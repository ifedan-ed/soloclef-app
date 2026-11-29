// The next moments a 5-field cron fires in a timezone, for the builder's
// "Next runs" line under an advanced expression (plan §2.6), and whether an
// expression is one the server will take. The server's own arithmetic is
// croniter's (backend app/automations/triggers/builtin/schedule/cron.py,
// croniter 6.2.2); this follows it step for step: minute hour day month
// weekday; `*`, lists, ranges and steps; three-letter month and day names; a
// field listing every value counts as `*` (croniter collapses it, except a
// full day-of-month or weekday list when the other field has no `*`); day of
// month and weekday both restricted means either matches (Vixie cron).
//
// Daylight saving, as croniter has it (`_calc` and `_add_tzinfo`): the next
// matching wall-clock time is found first, then placed in the zone.
// - A wall time in the spring gap moves to the first minute after the gap
//   (02:30 in New York on the spring day runs at 03:00), unless the hour
//   field is `*` (an hourly or every-minute cron), which skips to its next
//   match that exists instead (01:30, then 03:30).
// - A wall time the autumn change repeats runs twice: at the earlier
//   instant, and again at the later one (01:30 BST, then 01:30 GMT).
// Wall-clock times go through the phone's Intl for the zone.
// tests/automations-cron.test.ts compares this with croniter's own answers
// for a set of zones and changes (tests/fixtures/cron-croniter.json).
//
// Pure. The search gives up after CRON_SEARCH_DAYS so an expression that
// never fires (31 February) answers quickly.

/** How far ahead the next runs are looked for: 4 years of days (a 29 February). docs/limits.md, "Interface" (Automations). */
export const CRON_SEARCH_DAYS = 366 * 4;
/** How many next runs the builder shows: 3. docs/limits.md. */
export const CRON_NEXT_COUNT = 3;

export type CronFields = {
  minutes: Set<number>;
  hours: Set<number>;
  days: Set<number>;
  months: Set<number>;
  weekdays: Set<number>;
  /** croniter's "*" for the day of month (every day, written so or listed whole): not a restriction. */
  dayRestricted: boolean;
  weekdayRestricted: boolean;
  /** The hour field is croniter's "*": a wall time in the spring gap is skipped, not moved. */
  hourStar: boolean;
};

const MONTH_NAMES = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const DAY_NAMES = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

const FIELD_NAMES = ["Minute", "Hour", "Day of month", "Month", "Weekday"] as const;

class CronError extends Error {}

function parseField(raw: string, min: number, max: number, names: readonly string[] | null, label: string): Set<number> {
  const out = new Set<number>();
  const value = (token: string): number => {
    const t = token.toLowerCase();
    if (names) {
      const i = names.indexOf(t);
      if (i !== -1) return min === 0 && names === DAY_NAMES ? i : i + min;
    }
    if (!/^\d+$/.test(t)) throw new CronError(`${label}: "${token}" is not a number`);
    const n = Number(t);
    if (n < min || n > max) throw new CronError(`${label} must be ${min}–${max}`);
    return n;
  };
  for (const part of raw.split(",")) {
    if (!part) throw new CronError(`${label}: an empty entry in "${raw}"`);
    const [range, stepText] = part.split("/");
    if (stepText !== undefined && !/^\d+$/.test(stepText)) throw new CronError(`${label}: a step must be a number`);
    const step = stepText === undefined ? 1 : Number(stepText);
    if (step < 1) throw new CronError(`${label}: a step must be 1 or more`);
    let lo: number;
    let hi: number;
    if (range === "*") {
      lo = min;
      hi = max;
    } else if (range.includes("-")) {
      const [a, b] = range.split("-");
      lo = value(a);
      hi = value(b);
      if (lo > hi) throw new CronError(`${label}: "${range}" runs backwards`);
    } else {
      lo = value(range);
      hi = stepText === undefined ? lo : max;
    }
    for (let n = lo; n <= hi; n += step) out.add(n);
  }
  return out;
}

/** The cron's fields, or an error message in words. */
export function parseCron(cron: string): { fields: CronFields } | { error: string } {
  const parts = cron.trim().split(/\s+/);
  if (parts.length !== 5 || !cron.trim()) return { error: "Needs five fields: minute hour day month weekday" };
  try {
    const minutes = parseField(parts[0], 0, 59, null, FIELD_NAMES[0]);
    const hours = parseField(parts[1], 0, 23, null, FIELD_NAMES[1]);
    const days = parseField(parts[2], 1, 31, null, FIELD_NAMES[2]);
    const months = parseField(parts[3], 1, 12, MONTH_NAMES, FIELD_NAMES[3]);
    const weekdaysRaw = parseField(parts[4], 0, 7, DAY_NAMES, FIELD_NAMES[4]);
    // 7 is Sunday too.
    const weekdays = new Set([...weekdaysRaw].map((d) => d % 7));
    // croniter's expansion: a field that lists every value is "*", except a whole day-of-month (or
    // weekday) list while the other day field has no "*" in it (then both stay lists, and either matches).
    const dayStar = parts[2] === "*" || (days.size === 31 && parts[4].includes("*"));
    const weekdayStar = parts[4] === "*" || (weekdays.size === 7 && parts[2].includes("*"));
    const hourStar = parts[1] === "*" || hours.size === 24;
    return { fields: { minutes, hours, days, months, weekdays, dayRestricted: !dayStar, weekdayRestricted: !weekdayStar, hourStar } };
  } catch (e) {
    return { error: e instanceof CronError ? e.message : "Not a cron expression" };
  }
}

/** Null when the server would take it, else why not (its own message is similar). */
export function cronProblem(cron: string): string | null {
  const parsed = parseCron(cron);
  return "error" in parsed ? parsed.error : null;
}

// ---- Wall clock in a zone ----------------------------------------------------

type Wall = { year: number; month: number; day: number; hour: number; minute: number; weekday: number };

const formats = new Map<string, Intl.DateTimeFormat>();

/** The formatter for a zone, or null when this Intl doesn't know it. */
function formatter(zone: string): Intl.DateTimeFormat | null {
  const cached = formats.get(zone);
  if (cached) return cached;
  try {
    const f = new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric", weekday: "short" });
    formats.set(zone, f);
    return f;
  } catch {
    return null;
  }
}

function wallAt(instantMs: number, f: Intl.DateTimeFormat | null): Wall {
  if (!f) {
    const d = new Date(instantMs);
    return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(), hour: d.getUTCHours(), minute: d.getUTCMinutes(), weekday: d.getUTCDay() };
  }
  const parts: Record<string, string> = {};
  for (const p of f.formatToParts(new Date(instantMs))) parts[p.type] = p.value;
  // Some engines print 24 for midnight even with h23.
  const hour = Number(parts.hour) % 24;
  return { year: Number(parts.year), month: Number(parts.month), day: Number(parts.day), hour, minute: Number(parts.minute), weekday: DAY_NAMES.indexOf(parts.weekday.toLowerCase().slice(0, 3)) };
}

/** The zone's offset from UTC at an instant, in ms (east positive). */
function offsetAt(instantMs: number, f: Intl.DateTimeFormat | null): number {
  if (!f) return 0;
  const w = wallAt(instantMs, f);
  const asUtc = Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, 0);
  // Seconds are dropped from the wall clock: compare at the instant's minute.
  return asUtc - Math.floor(instantMs / 60_000) * 60_000;
}

/** A wall-clock minute as a number: its fields read as if UTC (ms). Naive arithmetic, as croniter's unaware time. */
type Naive = number;
const MINUTE = 60_000;
const naiveOf = (w: Omit<Wall, "weekday">): Naive => Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, 0);
const naiveWall = (n: Naive) => {
  const d = new Date(n);
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(), hour: d.getUTCHours(), minute: d.getUTCMinutes(), weekday: d.getUTCDay() };
};

/**
 * Every instant whose wall clock in the zone is this naive minute, earliest
 * first: none in the spring gap, two in the autumn repeat (the first and
 * the second time that wall clock comes round), else one. Offsets within 36 hours either side cover a change.
 */
function instantsOf(naive: Naive, f: Intl.DateTimeFormat | null): number[] {
  if (!f) return [naive];
  const offsets = new Set([offsetAt(naive - 36 * 3600_000, f), offsetAt(naive, f), offsetAt(naive + 36 * 3600_000, f)]);
  const found = new Set<number>();
  for (const offset of offsets) {
    const instant = naive - offset;
    if (naiveOf(wallAt(instant, f)) === naive) found.add(instant);
  }
  return [...found].sort((a, b) => a - b);
}

/** The instant of a wall time in the zone (the earlier one when the autumn change repeats it), or null in the spring gap. */
export function zonedToInstant(wall: Omit<Wall, "weekday">, zone: string): number | null {
  return instantsOf(naiveOf(wall), formatter(zone))[0] ?? null;
}

/** Whether the zone is one this Intl knows (the server checks with ZoneInfo). */
export function zoneKnown(zone: string): boolean {
  return formatter(zone) !== null;
}

const daysInMonth = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();

/** Which day field counts: the day of month, the weekday, or neither (both "*"). Both restricted is two searches (nextRun). */
type DayRule = "day" | "weekday" | "any";

function dayMatches(fields: CronFields, rule: DayRule, year: number, month: number, day: number): boolean {
  if (!fields.months.has(month)) return false;
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  if (rule === "day") return fields.days.has(day);
  if (rule === "weekday") return fields.weekdays.has(weekday);
  return true;
}

/** The first naive minute at or after `from` that matches (croniter's field-by-field search), or null within CRON_SEARCH_DAYS. */
function naiveMatch(fields: CronFields, rule: DayRule, from: Naive): Naive | null {
  const start = naiveWall(from);
  const hours = [...fields.hours].sort((a, b) => a - b);
  const minutes = [...fields.minutes].sort((a, b) => a - b);
  let { year, month, day } = start;
  for (let i = 0; i < CRON_SEARCH_DAYS; i += 1) {
    if (dayMatches(fields, rule, year, month, day)) {
      const first = i === 0;
      for (const hour of hours) {
        if (first && hour < start.hour) continue;
        for (const minute of minutes) {
          if (first && hour === start.hour && minute < start.minute) continue;
          return naiveOf({ year, month, day, hour, minute });
        }
      }
    }
    day += 1;
    if (day > daysInMonth(year, month)) {
      day = 1;
      month += 1;
      if (month > 12) {
        month = 1;
        year += 1;
      }
    }
  }
  return null;
}

/**
 * croniter's `_add_tzinfo` for the next run: the naive time placed in the
 * zone. A time that exists: its earlier instant, or the later one when the
 * earlier isn't after `now` (the autumn repeat's second pass). A time that
 * doesn't (the spring gap): the first wall minute after it that exists, with
 * `exists` false.
 */
function placeInZone(naive: Naive, now: number, f: Intl.DateTimeFormat | null): { instant: number; exists: boolean } {
  const found = instantsOf(naive, f);
  if (found.length) {
    const earlier = found[0];
    const later = found[found.length - 1];
    return { instant: earlier > now || later === earlier ? earlier : later, exists: true };
  }
  let wall = naive;
  for (let i = 0; i < 48 * 60; i += 1) {
    wall += MINUTE;
    const next = instantsOf(wall, f);
    if (next.length) return { instant: next[0], exists: false };
  }
  return { instant: naive, exists: false };
}

/** croniter's `_calc` for the next run after `now` (an instant), with one day rule; null when none within the search. */
function nextAfter(fields: CronFields, rule: DayRule, now: number, f: Intl.DateTimeFormat | null): number | null {
  // croniter: the wall clock of `now` plus one minute, seconds dropped.
  const nowNaive = naiveOf(wallAt(now, f));
  let naive = naiveMatch(fields, rule, nowNaive + MINUTE);
  if (naive === null) return null;
  let placed = placeInZone(naive, now, f);
  if (!placed.exists && (!(placed.instant > now) || fields.hourStar)) {
    // In the spring gap, and moving forward isn't the answer: the next match that exists.
    while (!placed.exists) {
      naive = naiveMatch(fields, rule, naive + MINUTE);
      if (naive === null) return null;
      placed = placeInZone(naive, now, f);
    }
  }
  const delta = offsetAt(placed.instant, f) - offsetAt(now, f);
  if (!delta) return placed.instant;
  // A change of offset between now and the match: is there a match at the other offset first?
  const alternativeNaive = naiveMatch(fields, rule, nowNaive + delta + MINUTE);
  if (alternativeNaive === null) return placed.instant;
  const alternative = placeInZone(alternativeNaive, now, f).instant;
  if (!(alternative > now)) return placed.instant;
  return placed.instant > alternative ? alternative : placed.instant;
}

/** croniter's `_calc_next`: day of month and weekday both restricted is two searches, the earlier wins. */
function nextRun(fields: CronFields, now: number, f: Intl.DateTimeFormat | null): number | null {
  if (fields.dayRestricted && fields.weekdayRestricted) {
    const byDay = nextAfter(fields, "day", now, f);
    const byWeekday = nextAfter(fields, "weekday", now, f);
    if (byDay === null) return byWeekday;
    if (byWeekday === null) return byDay;
    return Math.min(byDay, byWeekday);
  }
  const rule: DayRule = fields.dayRestricted ? "day" : fields.weekdayRestricted ? "weekday" : "any";
  return nextAfter(fields, rule, now, f);
}

/**
 * The next `count` instants (ms since the epoch) the cron fires in the zone
 * strictly after `after`, each found from the one before (as the server's
 * scheduler does). Empty when the expression never fires within
 * CRON_SEARCH_DAYS, or is invalid.
 */
export function nextRuns(cron: string, zone: string, after: Date | number = Date.now(), count = CRON_NEXT_COUNT): number[] {
  const parsed = parseCron(cron);
  if ("error" in parsed) return [];
  const f = formatter(zone);
  let now = typeof after === "number" ? after : after.getTime();
  const out: number[] = [];
  while (out.length < count) {
    const next = nextRun(parsed.fields, now, f);
    if (next === null) break;
    out.push(next);
    now = next;
  }
  return out;
}

/** A moment as the zone's wall clock, for the "Next runs" line: "Mon 12 Oct, 09:00". */
export function wallClockLabel(instantMs: number, zone: string): string {
  const f = formatter(zone);
  const w = wallAt(instantMs, f);
  const dayName = DAY_NAMES[w.weekday] ?? "";
  const monthName = MONTH_NAMES[w.month - 1] ?? "";
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  return `${cap(dayName)} ${w.day} ${cap(monthName)}, ${String(w.hour).padStart(2, "0")}:${String(w.minute).padStart(2, "0")}`;
}
