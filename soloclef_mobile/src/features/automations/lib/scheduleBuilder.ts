// A friendly schedule (frequency, time, days) to and from the 5-field cron
// the backend's `schedule` trigger takes (app/automations/triggers/builtin/
// schedule/params.py). A copy of the web's lib/automations/schedule-builder.ts:
// tests/automations-web.test.ts runs the web's own file against it.
//
// The builder never asks anyone to type cron: they pick a frequency and a
// time (and days), toCron compiles it. On edit, fromCron reads an expression
// back; one outside the family returns null and the raw-cron field takes over.

export type ScheduleFrequency = "hourly" | "daily" | "weekdays" | "weekly" | "monthly";

export interface ScheduleModel {
  frequency: ScheduleFrequency;
  /** 0–23. Ignored for hourly. */
  hour: number;
  /** 0–59. */
  minute: number;
  /** 0 (Sun) – 6 (Sat). Used by weekly. */
  daysOfWeek: number[];
  /** 1–31. Used by monthly. */
  dayOfMonth: number;
}

/** Monday first for the chips; the values are cron's (0 = Sunday). */
export const WEEKDAY_OPTIONS: readonly { value: number; short: string; long: string }[] = [
  { value: 1, short: "Mon", long: "Monday" },
  { value: 2, short: "Tue", long: "Tuesday" },
  { value: 3, short: "Wed", long: "Wednesday" },
  { value: 4, short: "Thu", long: "Thursday" },
  { value: 5, short: "Fri", long: "Friday" },
  { value: 6, short: "Sat", long: "Saturday" },
  { value: 0, short: "Sun", long: "Sunday" },
];

export const FREQUENCY_OPTIONS: readonly { value: ScheduleFrequency; label: string }[] = [
  { value: "hourly", label: "Every hour" },
  { value: "daily", label: "Every day" },
  { value: "weekdays", label: "Every weekday (Mon–Fri)" },
  { value: "weekly", label: "Specific days of the week" },
  { value: "monthly", label: "Once a month" },
];

export const DEFAULT_SCHEDULE: ScheduleModel = { frequency: "weekdays", hour: 9, minute: 0, daysOfWeek: [1], dayOfMonth: 1 };

const isInt = (value: string) => /^\d+$/.test(value);

function clamp(value: number, min: number, max: number): number {
  if (Number.isNaN(value)) return min;
  return Math.min(max, Math.max(min, value));
}

/** The 5-field cron for a schedule model. */
export function toCron(model: ScheduleModel): string {
  const minute = clamp(model.minute, 0, 59);
  const hour = clamp(model.hour, 0, 23);
  switch (model.frequency) {
    case "hourly":
      return `${minute} * * * *`;
    case "daily":
      return `${minute} ${hour} * * *`;
    case "weekdays":
      return `${minute} ${hour} * * 1-5`;
    case "weekly": {
      const days = [...new Set(model.daysOfWeek)].sort((a, b) => a - b);
      // No day picked would be an invalid cron: Monday stands in.
      return `${minute} ${hour} * * ${days.length > 0 ? days.join(",") : "1"}`;
    }
    case "monthly":
      return `${minute} ${hour} ${clamp(model.dayOfMonth, 1, 31)} * *`;
  }
}

/** The schedule model a 5-field cron reads back to, or null outside the family (the raw field takes over). */
export function fromCron(cron: string): ScheduleModel | null {
  const parts = cron.trim().split(/\s+/);
  if (parts.length !== 5) return null;
  const [minute, hour, dom, month, dow] = parts;

  if (month === "*" && dom === "*" && dow === "*" && hour === "*" && isInt(minute)) {
    return { ...DEFAULT_SCHEDULE, frequency: "hourly", minute: Number(minute) };
  }
  if (!isInt(minute) || !isInt(hour)) return null;
  const base = { hour: Number(hour), minute: Number(minute) };

  if (month === "*" && dom === "*" && dow === "*") return { ...DEFAULT_SCHEDULE, ...base, frequency: "daily" };
  if (month === "*" && dom === "*" && dow === "1-5") return { ...DEFAULT_SCHEDULE, ...base, frequency: "weekdays" };
  if (month === "*" && dom === "*" && /^[0-6](,[0-6])*$/.test(dow)) {
    const daysOfWeek = [...new Set(dow.split(",").map(Number))].sort((a, b) => a - b);
    return { ...DEFAULT_SCHEDULE, ...base, frequency: "weekly", daysOfWeek };
  }
  if (month === "*" && dow === "*" && isInt(dom)) return { ...DEFAULT_SCHEDULE, ...base, frequency: "monthly", dayOfMonth: Number(dom) };
  return null;
}
