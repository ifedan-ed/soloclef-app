// The upload's choices, as on the web's Upload tab and Nextcloud picker:
// Enable Vision LLM (the vision model describes images and the pictures in
// documents; costly, slower), and the four parsers, with what each does and
// why one can't run here.
import { Pressable, Switch, View } from "react-native";

import { Icon } from "../../../ui/Icon";
import { Text } from "../../../ui/Text";
import { makeStyles, useTheme } from "../../../ui/theme/ThemeProvider";
import { radius, space } from "../../../ui/theme/tokens";
import { known } from "../../../lib/api/openEnum";
import { type DocumentParser, PARSER_DESCRIPTIONS, parserLabel, type ParserChoice, unavailableReasonText } from "../parserChoice";

export function ParserOptions({ choice, parser, onParser, vision, onVision, disabled, testID }: {
  choice: ParserChoice;
  parser: DocumentParser | undefined;
  onParser: (parser: DocumentParser) => void;
  vision: boolean;
  onVision: (on: boolean) => void;
  disabled?: boolean;
  testID: string;
}) {
  const st = useStyles();
  const { colors } = useTheme();
  return (
    <View style={st.box}>
      <View style={st.visionRow}>
        <View style={st.visionText}>
          <Text variant="label">Enable Vision LLM</Text>
          <Text variant="caption" tone="muted">
            Describes images using AI vision (costly, slower)
          </Text>
        </View>
        <Switch value={vision} onValueChange={onVision} disabled={disabled} accessibilityLabel="Enable Vision LLM" trackColor={{ true: colors.brand, false: colors.muted }} testID={`${testID}-vision`} />
      </View>
      {choice.options.length > 0 ? (
        <View>
          <Text variant="label" style={st.parserTitle}>
            Parser
          </Text>
          <View style={st.cards} accessibilityRole="radiogroup" accessibilityLabel="Parser">
            {choice.options.map((option) => {
              const selected = parser === option.parser;
              const off = !option.available || disabled;
              return (
                <Pressable
                  key={option.parser}
                  testID={`${testID}-parser-${option.parser}`}
                  accessibilityRole="radio"
                  accessibilityLabel={parserLabel(option.parser)}
                  accessibilityState={{ selected, checked: selected, disabled: off }}
                  aria-checked={selected}
                  aria-disabled={off}
                  disabled={off}
                  onPress={() => onParser(option.parser)}
                  style={[st.card, { borderColor: selected ? colors.primary : colors.border }, selected && { backgroundColor: colors.muted }, off && st.off]}
                >
                  <Icon name={option.parser === "local" ? "drive" : "cloud"} size={16} color={selected ? colors.fg : colors.mutedFg} />
                  <View style={st.cardText}>
                    <Text variant="label">{parserLabel(option.parser)}</Text>
                    <Text variant="caption" tone="muted">
                      {option.available ? (known(PARSER_DESCRIPTIONS, option.parser) ?? "") : unavailableReasonText(option.unavailableReason)}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  box: { gap: space[3] },
  visionRow: { flexDirection: "row", alignItems: "center", gap: space[3], padding: space[3], borderRadius: radius.md, backgroundColor: c.panel },
  visionText: { flex: 1, minWidth: 0 },
  parserTitle: { marginBottom: space[2] },
  cards: { flexDirection: "row", gap: space[2] },
  card: { flex: 1, flexDirection: "row", alignItems: "flex-start", gap: space[2], padding: space[3], borderRadius: radius.md, borderWidth: 1 },
  cardText: { flex: 1, minWidth: 0 },
  off: { opacity: 0.6 },
}));
