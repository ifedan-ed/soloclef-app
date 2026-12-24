// The words of the automations screens: an automation's status pill, a
// trigger's one line ("Mon–Fri at 09:00 · UTC"), where a run came from, and
// the web's wording of the empty states. Pure: tests/automations-words.test.ts.
import { APP_NAME } from "../../../lib/appName/appName";
import type { PillTone } from "../../../ui/Pill";
import type { AutomationStatus, RunSummary, Trigger } from "../model";
import { describeCron } from "./describeCron";

export const AUTOMATION_STATUS_WORDS: Record<AutomationStatus, { label: string; tone: PillTone }> = {
  active: { label: "Active", tone: "success" },
  paused: { label: "Paused", tone: "warning" },
  archived: { label: "Archived", tone: "muted" },
};

/** A trigger's schedule in words, its timezone, and whether it is off (the web's automation-triggers-summary.tsx). */
export function triggerWords(trigger: Pick<Trigger, "type" | "params" | "enabled">): { label: string; timezone: string | null; off: boolean } {
  if (trigger.type === "schedule") {
    const cron = typeof trigger.params.cron === "string" ? trigger.params.cron : undefined;
    const tz = typeof trigger.params.timezone === "string" ? trigger.params.timezone : "UTC";
    return { label: cron ? describeCron(cron) : "Schedule", timezone: tz, off: !trigger.enabled };
  }
  const t = trigger.type as string;
  return { label: t.charAt(0).toUpperCase() + t.slice(1), timezone: null, off: !trigger.enabled };
}

/** One line for a list of triggers (the web's): "No triggers", one trigger's words, or "N triggers". */
export function triggersLine(triggers: readonly Pick<Trigger, "type" | "params" | "enabled">[]): string {
  if (triggers.length === 0) return "No triggers";
  if (triggers.length > 1) return `${triggers.length} triggers`;
  const w = triggerWords(triggers[0]);
  return [w.label, w.timezone, w.off ? "Off" : null].filter(Boolean).join(" · ");
}

/** Where a run came from: "Manual" without a trigger (the web's words), else the trigger's kind. */
export function runSourceWords(run: Pick<RunSummary, "trigger_id">, triggers: readonly Pick<Trigger, "id" | "type">[] | undefined): string {
  if (run.trigger_id == null) return "Manual";
  const trigger = triggers?.find((t) => t.id === run.trigger_id);
  if (!trigger) return `Trigger #${run.trigger_id}`;
  if (trigger.type === "schedule") return "Scheduled";
  if (trigger.type === "event") return "Event";
  return "Manual";
}

/** The next status a Pause or Resume asks for, and the button's word (the web's row actions). */
export function toggleWords(status: AutomationStatus): { next: AutomationStatus; label: string; icon: "pause" | "play" } | null {
  if (status === "archived") return null;
  return status === "active" ? { next: "paused", label: "Pause", icon: "pause" } : { next: "active", label: "Resume", icon: "play" };
}

/**
 * Archive, or Restore an archived one (the app's; the web's pages have
 * neither, though its API takes both). Archiving stops it as Pause does,
 * cancelling a run that waits or runs, and keeps it with its runs as
 * read-only history under Archived. A restored one comes back paused, so
 * nothing fires until someone resumes it.
 */
export function archiveWords(status: AutomationStatus): { next: AutomationStatus; label: string; icon: "archive" | "unarchive"; detail: string } {
  return status === "archived"
    ? { next: "paused", label: "Restore", icon: "unarchive", detail: "Back as paused; resume it to fire again" }
    : { next: "archived", label: "Archive", icon: "archive", detail: "Stops it and keeps it, with its runs, under Archived" };
}

/** The toast after a status change: the web's words for Pause and Resume, the app's for Archive and Restore. */
export function statusToast(next: AutomationStatus, from?: AutomationStatus): string {
  if (from === "archived") return "Automation restored, paused";
  return next === "paused" ? "Automation paused" : next === "active" ? "Automation resumed" : "Automation archived";
}

export const AUTOMATIONS_EMPTY_LINE = `Automations let ${APP_NAME} run tasks on a schedule. Describe what you want in a notebook's chat and ${APP_NAME} drafts it for you to check.`;
export const RUNS_EMPTY_LINE = "This automation hasn't fired. Once a trigger fires (or you invoke it manually), runs will appear here.";
export const TRIGGERS_EMPTY_LINE = "This automation can still be invoked, but nothing will fire it on its own.";

/** The count line under the tab's title: "3 automations". */
export function countLine(total: number): string {
  return `${total} automation${total === 1 ? "" : "s"}`;
}
