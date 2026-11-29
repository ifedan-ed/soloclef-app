// A task's instructions with @mentions (plan §2.6: "the @mention input uses
// the composer's mention engine"): typing "@" opens a panel docked under the
// field (never at the caret, §3.6) listing the account's documents,
// folders and connectors that match what follows; a tap puts "@Title" in
// the text and keeps the mention's id for the run (lib/mentions.ts). The
// mentions show as chips under the field, each with Remove; a token typed
// over drops its mention.
import { useState } from "react";
import { Pressable, View } from "react-native";

import { Field } from "../../../ui/Field";
import { Icon, type IconName } from "../../../ui/Icon";
import { Loading } from "../../../ui/Problem";
import { Text } from "../../../ui/Text";
import { makeStyles, useTheme } from "../../../ui/theme/ThemeProvider";
import { radius, space, TOUCH } from "../../../ui/theme/tokens";
import { caretAfterEdit, insertMention, mentionKey, openMentionQuery, mentionsStillInText, withoutMentionToken, type Mention } from "../lib/mentions";
import { useMentionSearch } from "../queries";

/** The panel lists at most this many matches: 12. docs/limits.md, "Interface" (Automations). */
export const MENTION_PANEL_ROWS = 12;

const KIND_ICON: Record<Mention["kind"], IconName> = { doc: "document", folder: "folder", connector: "connector" };
const KIND_WORD: Record<Mention["kind"], string> = { doc: "Document", folder: "Folder", connector: "Connector" };

export function MentionInput({ value, mentions, onChange, error, testID }: {
  value: string;
  mentions: Mention[];
  onChange: (text: string, mentions: Mention[]) => void;
  error?: string;
  testID: string;
}) {
  const st = useStyles();
  const { colors } = useTheme();
  const [caret, setCaret] = useState(value.length);
  const hit = openMentionQuery(value, caret, mentions);
  const search = useMentionSearch(hit ? hit.query : null);
  const have = new Set(mentions.map(mentionKey));
  const matches = search.matches.filter((m) => !have.has(mentionKey(m))).slice(0, MENTION_PANEL_ROWS);
  const pick = (m: Mention) => {
    const next = insertMention(value, caret, m);
    setCaret(next.caret);
    onChange(next.text, [...mentions, m]);
  };
  return (
    <View style={st.wrap}>
      <Field
        label="What should the agent do?"
        hideLabel
        multiline
        value={value}
        onChangeText={(text) => {
          setCaret(caretAfterEdit(value, text));
          onChange(text, mentionsStillInText(text, mentions));
        }}
        onSelectionChange={(e) => setCaret(e.nativeEvent.selection.end)}
        placeholder="What should the agent do? e.g. Summarize new docs in @Marketing since the last run."
        hint="Type @ to reference files, folders, or connectors for extra context."
        error={error}
        testID={testID}
      />
      {hit ? (
        <View style={st.panel} testID={`${testID}-mentions`} accessibilityRole="list" accessibilityLabel="Mention suggestions">
          <Text variant="caption" tone="muted" style={st.panelTitle}>
            {hit.query ? `MATCHES FOR "@${hit.query}"` : "MENTION A DOCUMENT, FOLDER OR CONNECTOR"}
          </Text>
          <Loading on={search.isPending && matches.length === 0} />
          {!search.isPending && matches.length === 0 ? (
            <Text variant="small" tone="muted" style={st.panelTitle} testID={`${testID}-mentions-none`}>
              Nothing matches.
            </Text>
          ) : null}
          {matches.map((m) => (
            <Pressable
              key={mentionKey(m)}
              testID={`${testID}-mention-${m.kind}-${m.id}`}
              accessibilityRole="button"
              accessibilityLabel={`${KIND_WORD[m.kind]}: ${m.title}`}
              onPress={() => pick(m)}
              style={({ pressed }) => [st.match, pressed && { backgroundColor: colors.muted }]}
            >
              <Icon name={KIND_ICON[m.kind]} size={16} color={colors.mutedFg} />
              <Text variant="small" numberOfLines={1} style={st.grow}>
                {m.title}
              </Text>
              <Text variant="caption" tone="muted">
                {KIND_WORD[m.kind]}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {mentions.length ? (
        <View style={st.chips} testID={`${testID}-chips`}>
          {mentions.map((m) => (
            <View key={mentionKey(m)} style={st.chip} testID={`${testID}-chip-${m.kind}-${m.id}`}>
              <Icon name={KIND_ICON[m.kind]} size={14} color={colors.mutedFg} />
              <Text variant="caption" numberOfLines={1} style={st.chipText}>
                {m.title}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Remove mention ${m.title}`}
                hitSlop={8}
                onPress={() => onChange(withoutMentionToken(value, m), mentions.filter((x) => mentionKey(x) !== mentionKey(m)))}
                testID={`${testID}-chip-${m.kind}-${m.id}-remove`}
              >
                <Icon name="close" size={14} color={colors.mutedFg} />
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  wrap: { gap: space[2] },
  grow: { flex: 1, minWidth: 0 },
  panel: { borderRadius: radius.md, borderWidth: 1, borderColor: c.border, backgroundColor: c.card, paddingVertical: space[1] },
  panelTitle: { paddingHorizontal: space[3], paddingVertical: space[1] },
  match: { flexDirection: "row", alignItems: "center", gap: space[2], minHeight: TOUCH, paddingHorizontal: space[3] },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space[1] },
  chip: { flexDirection: "row", alignItems: "center", gap: 6, borderRadius: radius.pill, borderWidth: 1, borderColor: c.border, paddingLeft: space[2], paddingRight: space[2], minHeight: 32, maxWidth: "100%" },
  chipText: { flexShrink: 1 },
}));
