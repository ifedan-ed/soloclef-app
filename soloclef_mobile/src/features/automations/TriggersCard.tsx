// The Triggers card on the automation page (the web's
// automation-triggers-section.tsx): each trigger's schedule in words, its
// timezone, its switch (by role), and when it next fires; a tap opens the
// Triggers page where it can be edited, removed or another added.
import { router } from "expo-router";
import { Pressable, Switch, View } from "react-native";

import { Button } from "../../ui/Button";
import { Card, CardTitle } from "../../ui/Card";
import { feel } from "../../ui/haptics";
import { Icon } from "../../ui/Icon";
import { Text } from "../../ui/Text";
import { makeStyles, useTheme } from "../../ui/theme/ThemeProvider";
import { radius, space, TOUCH } from "../../ui/theme/tokens";
import { formatRelativeFutureDate, fullDate } from "./lib/relativeDate";
import { TRIGGERS_EMPTY_LINE, triggerWords } from "./lib/words";
import type { Trigger } from "./model";
import { useAutomationMutations } from "./queries";

export function TriggersCard({ automationId, triggers, testID = "triggers" }: { automationId: number; triggers: readonly Trigger[]; testID?: string }) {
  const st = useStyles();
  const { colors } = useTheme();
  const { updateTrigger } = useAutomationMutations();
  const manage = () => router.push({ pathname: "/automation/[id]/triggers", params: { id: String(automationId) } });
  return (
    <Card testID={testID}>
      <CardTitle title="Triggers" subtitle="When this automation runs" right={<Button small kind="secondary" icon="edit" label="Manage" onPress={manage} testID={`${testID}-manage`} />} />
      {triggers.length === 0 ? (
        <View style={st.empty} testID={`${testID}-empty`}>
          <Icon name="noSchedule" size={24} color={colors.mutedFg} />
          <Text variant="label">No triggers attached</Text>
          <Text variant="caption" tone="muted" style={{ textAlign: "center" }}>
            {TRIGGERS_EMPTY_LINE}
          </Text>
        </View>
      ) : (
        triggers.map((trigger) => {
          const w = triggerWords(trigger);
          const next = trigger.next_fire_at ? formatRelativeFutureDate(trigger.next_fire_at) : null;
          const label = [w.label, w.timezone, w.off ? "off" : "on", trigger.next_fire_at ? `next fire ${fullDate(trigger.next_fire_at)}` : null].filter(Boolean).join(", ");
          // The words open the triggers page; the switch sits beside them, not inside: a switch inside a button
          // is hidden from VoiceOver (an accessible parent swallows its children) and its tap opened the page too.
          const words = (
            <>
              <Icon name="schedule" size={18} color={colors.mutedFg} />
              <View style={st.grow}>
                <Text variant="label" numberOfLines={2} testID={`${testID}-${trigger.id}-words`}>
                  {w.label}
                </Text>
                {w.timezone ? (
                  <Text variant="caption" tone="muted">
                    {w.timezone}
                  </Text>
                ) : null}
                {next ? (
                  <Text variant="caption" tone={trigger.enabled ? "default" : "muted"} testID={`${testID}-${trigger.id}-next`}>
                    Next fire: {next}
                  </Text>
                ) : null}
              </View>
            </>
          );
          return (
            <View key={trigger.id} testID={`${testID}-${trigger.id}`} style={st.trigger}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={label}
                accessibilityHint="Opens the triggers page"
                onPress={() => {
                  feel("choice");
                  manage();
                }}
                style={({ pressed }) => [st.row, st.grow, st.words, pressed && { backgroundColor: colors.muted }]}
                testID={`${testID}-${trigger.id}-open`}
              >
                {words}
              </Pressable>
              <Switch
                testID={`${testID}-${trigger.id}-switch`}
                value={trigger.enabled}
                disabled={updateTrigger.isPending}
                onValueChange={(enabled) => updateTrigger.mutate({ id: automationId, triggerId: trigger.id, body: { enabled } })}
                accessibilityLabel={`Trigger ${w.label}`}
                trackColor={{ true: colors.brand }}
                thumbColor={trigger.enabled ? colors.primaryFg : undefined}
              />
            </View>
          );
        })
      )}
    </Card>
  );
}

const useStyles = makeStyles((c) => ({
  grow: { flex: 1, minWidth: 0 },
  row: { flexDirection: "row", alignItems: "center", gap: space[2] },
  trigger: { flexDirection: "row", alignItems: "center", gap: space[2], paddingRight: space[3], minHeight: TOUCH, borderRadius: radius.sm, borderWidth: 1, borderColor: c.border, backgroundColor: c.bg, overflow: "hidden" },
  words: { alignItems: "flex-start", padding: space[3] },
  empty: { alignItems: "center", gap: space[1], padding: space[4], borderRadius: radius.sm, borderWidth: 1, borderStyle: "dashed", borderColor: c.border },
}));
