import { known } from "../lib/api/openEnum";
import { ICONS, type IconName } from "./icons";
import { useTheme } from "./theme/ThemeProvider";

export type { IconName };

/** An icon by its role, in the theme's text colour unless told otherwise. Decorative: the control around it carries the label. */
/** `fill` fills the glyph's shape (a chosen star); none by default, as every other icon is an outline. */
export function Icon({ name, size = 22, color, strokeWidth = 2, fill }: { name: IconName; size?: number; color?: string; strokeWidth?: number; fill?: string }) {
  const { colors } = useTheme();
  // A name worked out from a server value (a kind, a type) may be one this build has no glyph for:
  // a plain "i" then, never an undefined component that takes the screen down (lib/api/openEnum.ts).
  const Glyph = ICONS[known(ICONS, name) ? name : "info"];
  return <Glyph size={size} color={color ?? colors.fg} strokeWidth={strokeWidth} fill={fill ?? "none"} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />;
}
