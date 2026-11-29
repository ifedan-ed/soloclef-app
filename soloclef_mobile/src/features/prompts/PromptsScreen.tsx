// More → My prompts (plan §2.9; the web's PromptsContent): the person's
// saved prompt templates, triggered with / in the composer. New and Edit
// are one sheet (PromptFormSheet); a row's actions (edit, delete) are
// another, with the delete confirmed on a page of it.
import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";

import { errorMessage } from "../../lib/api/errors";
import { Badge } from "../../ui/Card";
import { Button } from "../../ui/Button";
import { Header } from "../../ui/Header";
import { IconButton } from "../../ui/IconButton";
import { Screen } from "../../ui/Screen";
import { Text } from "../../ui/Text";
import { feel } from "../../ui/haptics";
import { makeStyles } from "../../ui/theme/ThemeProvider";
import { gutter, radius, space } from "../../ui/theme/tokens";
import { useDelayedFlag } from "../../ui/useDelayedFlag";
import { useColumn } from "../../ui/layout/useWide";
import { openSheet } from "../sheets/catalog";
import { useMe } from "../settings/account";
import { PROMPT_CLAMP_CHARS, PROMPT_MODES } from "./promptForm";
import { usePrompts, type Prompt } from "./promptQueries";

export function PromptsScreen() {
  const st = useStyles();
  const column = useColumn();
  const me = useMe();
  const prompts = usePrompts(me.data?.id);
  const waiting = useDelayedFlag(prompts.isPending);
  const list = prompts.data ?? [];
  return (
    <Screen edges={["top", "bottom", "left", "right"]} testID="screen-you-prompts">
      <Header title="My prompts" right={<IconButton icon="plus" label="New prompt" onPress={() => openSheet("prompt-form", {})} testID="prompts-new" />} />
      <ScrollView contentContainerStyle={[st.body, column]}>
        <Text variant="small" tone="muted">
          Prompt templates you trigger with / in the chat composer. Transform rewrites your text; Explore answers a question about it.
        </Text>
        {prompts.error ? (
          <View style={st.block}>
            <Text tone="danger" accessibilityRole="alert" testID="prompts-error">
              {errorMessage(prompts.error, "Couldn't load your prompts.")}
            </Text>
            <Button label="Try again" kind="secondary" icon="refresh" onPress={() => void prompts.refetch()} testID="prompts-retry" />
          </View>
        ) : prompts.data && list.length === 0 ? (
          <View style={st.empty} testID="prompts-empty">
            <Text variant="label">No prompts yet</Text>
            <Text variant="small" tone="muted">
              Create prompts to quickly transform or explore text with /.
            </Text>
            <Button label="New prompt" icon="plus" kind="secondary" onPress={() => openSheet("prompt-form", {})} testID="prompts-empty-new" />
          </View>
        ) : waiting ? (
          <Text tone="muted" testID="prompts-loading">
            Loading…
          </Text>
        ) : (
          list.map((prompt) => <PromptRow key={prompt.id} prompt={prompt} />)
        )}
      </ScrollView>
    </Screen>
  );
}

function PromptRow({ prompt }: { prompt: Prompt }) {
  const st = useStyles();
  const [expanded, setExpanded] = useState(false);
  const mode = PROMPT_MODES.find((m) => m.value === prompt.mode)?.label ?? prompt.mode;
  const long = prompt.prompt.length > PROMPT_CLAMP_CHARS;
  return (
    <Pressable
      testID={`prompt-${prompt.id}`}
      accessibilityRole="button"
      accessibilityLabel={`${prompt.name}, ${mode}. Actions`}
      onPress={() => {
        feel("choice");
        openSheet("prompt-actions", { prompt });
      }}
      style={({ pressed }) => [st.card, pressed && st.pressed]}
    >
      <View style={st.titleRow}>
        <Text variant="label" style={st.title} numberOfLines={1}>
          {prompt.name}
        </Text>
        <Badge label={mode} testID={`prompt-${prompt.id}-mode`} />
      </View>
      <Text variant="small" tone="muted" numberOfLines={expanded ? undefined : 2} testID={`prompt-${prompt.id}-text`}>
        {prompt.prompt}
      </Text>
      {long ? (
        <Button label={expanded ? "See less" : "See more"} kind="ghost" small onPress={() => setExpanded((e) => !e)} testID={`prompt-${prompt.id}-more`} style={st.more} />
      ) : null}
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  body: { padding: gutter, gap: space[3], paddingBottom: space[8] },
  block: { gap: space[3] },
  empty: { borderWidth: 1, borderStyle: "dashed", borderColor: c.border, borderRadius: radius.md, padding: space[5], gap: space[2], alignItems: "center" },
  card: { borderWidth: 1, borderColor: c.border, borderRadius: radius.md, backgroundColor: c.card, padding: space[4], gap: space[2] },
  pressed: { backgroundColor: c.muted },
  titleRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: space[2] },
  title: { flexShrink: 1 },
  more: { alignSelf: "flex-start" },
}));
