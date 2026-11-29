// A card's phase as the person sees it (the web's useHitlPhase): pending
// (the buttons), processing (decided, the server not done yet), complete,
// rejected. It starts from the markers on the card's result, so a card drawn
// again from the saved chat reads right; "processing" ends when the server
// marks the card done, or after HITL_COMPLETE_FALLBACK_MS all the same.
import { useEffect, useState } from "react";

import { HITL_COMPLETE_FALLBACK_MS, phaseOf, type HitlPhase } from "../../../lib/chat/hitl";

export function usePhase(result: { __decided__?: string | null; __completed__?: boolean }): { phase: HitlPhase; setProcessing: () => void; setRejected: () => void } {
  const fromResult = phaseOf(result);
  const [local, setLocal] = useState<HitlPhase | null>(null);
  // The server's say wins once it marks the card decided or done; a local press only moves it on.
  const phase: HitlPhase = fromResult === "pending" ? (local ?? "pending") : fromResult === "processing" && local === "complete" ? "complete" : fromResult;
  useEffect(() => {
    if (phase !== "processing") return;
    const timer = setTimeout(() => setLocal("complete"), HITL_COMPLETE_FALLBACK_MS);
    return () => clearTimeout(timer);
  }, [phase]);
  return { phase, setProcessing: () => setLocal("processing"), setRejected: () => setLocal("rejected") };
}
