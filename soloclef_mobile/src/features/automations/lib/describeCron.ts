// A 5-field cron in words, for the patterns the drafter and the builder
// produce (daily, weekdays, weekly, monthly, hourly); anything else shows
// as the expression itself, never a guess. A copy of the web's
// lib/automations/describe-cron.ts (tests/automations-web.test.ts).

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function describeCron(cron: string): string {
  const parts = cron.trim().split(/\s+/);
  if (parts.length !== 5) return cron;
  const [minute, hour, dom, month, dow] = parts;

  if (month === "*" && dom === "*" && dow === "*" && /^\d+$/.test(minute) && /^\d+$/.test(hour)) {
    return `Daily at ${formatTime(hour, minute)}`;
  }
  if (month === "*" && dom === "*" && dow === "1-5" && /^\d+$/.test(minute) && /^\d+$/.test(hour)) {
    return `Mon–Fri at ${formatTime(hour, minute)}`;
  }
  if (month === "*" && dom === "*" && /^\d+$/.test(minute) && /^\d+$/.test(hour) && /^[\d,]+$/.test(dow)) {
    const days = dow
      .split(",")
      .map((d) => DAY_NAMES[Number(d) % 7])
      .filter(Boolean)
      .join(", ");
    if (days) return `${days} at ${formatTime(hour, minute)}`;
  }
  if (month === "*" && dow === "*" && /^\d+$/.test(dom) && /^\d+$/.test(hour) && /^\d+$/.test(minute)) {
    return `Day ${dom} of each month at ${formatTime(hour, minute)}`;
  }
  if (month === "*" && dom === "*" && dow === "*" && hour === "*" && /^\d+$/.test(minute)) {
    return minute === "0" ? "Every hour" : `Every hour at :${minute.padStart(2, "0")}`;
  }
  return cron;
}

function formatTime(hour: string, minute: string): string {
  return `${hour.padStart(2, "0")}:${minute.padStart(2, "0")}`;
}
