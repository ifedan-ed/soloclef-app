// A figure the chat drew in its answer (the draw_figure tool): the light or
// the dark SVG by the app's theme, the full width of the answer, as tall as
// its own proportions make it, so the answer below never moves once it is
// there. The figure carries its own title and caption, so the card adds no
// words; a screen reader hears the figure's alt text. Nothing shows while the
// call runs, for a refused call (the model is told why and tries again), or
// for a card that is not a figure (lib/chat/figures.ts checks it).
//
// No full-screen view: the app's picture viewer (features/sheets/ImageSheet.tsx)
// draws with expo-image, which on iOS leaves out an SVG's text.
import { memo } from "react";
import { View } from "react-native";

import { figureAspect, parseFigureCard, type FigureCard as Card } from "../../../lib/chat/figures";
import type { ToolCallPart } from "../../../lib/chat/parts";
import { makeStyles, useTheme } from "../../../ui/theme/ThemeProvider";
import { radius } from "../../../ui/theme/tokens";
import { FigureFrame } from "./FigureFrame";

export function FigureCard({ part }: { part: ToolCallPart }) {
  // Read once per result object (parseFigureCard keeps it), so a long chat costs nothing here.
  const card = parseFigureCard(part.result);
  return card ? <Figure card={card} /> : null;
}

/** Memoised on the card: the answer re-rendering around it (while the turn streams) leaves it alone; only a change of theme draws it again, with the other SVG. */
const Figure = memo(function Figure({ card }: { card: Card }) {
  const st = useStyles();
  const { scheme } = useTheme();
  const svg = scheme === "dark" ? card.svg_dark : card.svg;
  const label = card.alt.trim() || card.title;
  return (
    <View style={st.frame} accessible accessibilityRole="image" accessibilityLabel={label} testID="tool-figure">
      {/* The figure's box inside the border: the border's width is not the drawing's, so the proportions are exact. */}
      <View style={{ width: "100%", aspectRatio: figureAspect(card) }} testID="tool-figure-box">
        <FigureFrame svg={svg} alt={label} />
      </View>
    </View>
  );
});

const useStyles = makeStyles((c) => ({
  frame: { borderRadius: radius.lg, overflow: "hidden", borderWidth: 1, borderColor: c.border },
}));
