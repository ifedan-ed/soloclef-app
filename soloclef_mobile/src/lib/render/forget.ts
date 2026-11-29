// Signing out (features/auth/signOutSteps.ts, step 5 "cache"): the answers
// and formulas the renderer keeps in memory are the person's text, so they
// go with the saved cache, and so does any reading still waiting, and the
// diagram Full screen was opened for. A drawn diagram lives only in its
// block's state (ui/markdown/MermaidBlock.tsx) and goes with the screen.
import { forgetReadAnswers } from "./blocks";
import { forgetMath } from "./math";
import { forgetOpenedDiagram } from "./mermaid/mermaid";
import { dropSlices } from "./slices";

export function forgetRendering(): void {
  dropSlices();
  forgetReadAnswers();
  forgetMath();
  forgetOpenedDiagram();
}
