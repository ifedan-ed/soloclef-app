// Studio outputs being made, as working-strip items, in the web's words
// (the website's features/notebooks/ui/studio/studio-output-row.tsx and
// lib/output-phase.ts): "Rendering · 40%", "Generating 40%", "Queued". The
// words themselves live in lib/studio/labels.ts with the rest of the Studio's.
import { known, plainWords } from "../../../lib/api/openEnum";
import type { StudioOutput } from "../../../lib/api/models";
import { isInFlight, knownPhase } from "../../../lib/studio/catalog";
import { KIND_LABELS, PHASE_LABELS, STATUS_LABELS, WORDS } from "../../../lib/studio/labels";
import type { WorkItem } from "./workingStore";

export { KIND_LABELS, PHASE_LABELS, isInFlight };

export function outputStatus(output: Pick<StudioOutput, "status" | "phase" | "progress">): string {
  const phase = output.status === "running" ? knownPhase(output.phase) : null;
  const progress = output.progress ? Math.round(output.progress) : null;
  if (phase) return progress ? WORDS.phase_progress(PHASE_LABELS[phase], progress) : PHASE_LABELS[phase];
  if (output.status === "running") return progress ? WORDS.status_progress(progress) : STATUS_LABELS.running;
  // A status this build has no words for (the server added one): its name in plain words.
  return known(STATUS_LABELS, output.status) ?? plainWords(output.status);
}

export function outputWork(outputs: readonly StudioOutput[]): WorkItem[] {
  return outputs
    .filter((o) => isInFlight(o.status))
    .map((o) => ({
      key: String(o.id),
      kind: "output" as const,
      label: KIND_LABELS[o.kind] ?? o.title,
      status: outputStatus(o),
      startedAt: Date.parse(o.created_at) || undefined,
    }));
}
