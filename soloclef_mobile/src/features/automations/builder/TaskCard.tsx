// One task of the builder (the web's task-item.tsx and task-reach-fields.tsx):
// its instructions with @mentions, Can use (its reach), the notebook it
// answers from, the notebook its result is saved to, and, under Advanced,
// its own retries and time limit. Move up, Move down and Remove serve screen
// readers as well as fingers (plan §2.6).
import { useState } from "react";
import { Pressable, View } from "react-native";

import type { Notebook } from "../../../lib/api/models";
import { Icon } from "../../../ui/Icon";
import { IconButton } from "../../../ui/IconButton";
import { ANSWER_FROM, SAVE_RESULT_TO } from "../lib/reachWording";
import { Select } from "../../../ui/Select";
import { Text } from "../../../ui/Text";
import { makeStyles } from "../../../ui/theme/ThemeProvider";
import { radius, space, TOUCH } from "../../../ui/theme/tokens";
import type { Choice } from "../../sheets/ChooseSheet";
import { RETRIES_MAX, TIMEOUT_MAX_SECONDS, type BuilderTask, type TaskScope } from "../lib/builderSchema";
import { MentionInput } from "./MentionInput";
import { NumberField } from "./NumberField";

/** What a task may read (the web's SCOPES). */
// Worded for a run nobody watches: it can search the web, but not read a page
// in full (reading one asks first, and nobody is there to ask). The web's
// builder (task-reach-fields.tsx) and draft card say the same.
export const SCOPES: readonly { value: TaskScope; label: string; hint: string }[] = [
  { value: "documents", label: "Your documents", hint: "Searches your documents and notes." },
  { value: "all", label: "Your documents and the web", hint: "Also web search (Exa or Tavily, if connected), PubMed, arXiv and preprints." },
  { value: "web", label: "The web only", hint: "Web and research search, not your documents." },
];

const ANY = "any";
const NONE = "none";

/** The notebook choices, with a deleted one still shown as picked until changed (the web's "A deleted notebook"). */
export function notebookChoices(notebooks: readonly Notebook[] | undefined, picked: number | null, none: { value: string; label: string }): Choice[] {
  const list = (notebooks ?? []).map((n) => ({ value: String(n.id), label: n.title || "Untitled notebook" }));
  if (picked !== null && !(notebooks ?? []).some((n) => n.id === picked)) list.push({ value: String(picked), label: "A deleted notebook" });
  return [none, ...list];
}

export function TaskCard({ index, total, task, notebooks, error, onChange, onMoveUp, onMoveDown, onRemove, testID }: {
  index: number;
  total: number;
  task: BuilderTask;
  notebooks: readonly Notebook[] | undefined;
  error?: string;
  onChange: (patch: Partial<BuilderTask>) => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onRemove: () => void;
  testID: string;
}) {
  const st = useStyles();
  const [advanced, setAdvanced] = useState(task.maxRetries !== null || task.timeoutSeconds !== null);
  const scope = SCOPES.find((s) => s.value === task.scope) ?? SCOPES[0];
  return (
    <View style={st.card} testID={testID}>
      <View style={st.head}>
        <Text variant="label" accessibilityRole="header">
          Task {index + 1}
        </Text>
        <View style={st.tools}>
          <IconButton icon="up" label={`Move task ${index + 1} up`} disabled={index === 0} onPress={onMoveUp} testID={`${testID}-up`} />
          <IconButton icon="down" label={`Move task ${index + 1} down`} disabled={index === total - 1} onPress={onMoveDown} testID={`${testID}-down`} />
          <IconButton icon="delete" label={`Remove task ${index + 1}`} disabled={total === 1} onPress={onRemove} testID={`${testID}-remove`} />
        </View>
      </View>
      <MentionInput value={task.query} mentions={task.mentions} onChange={(query, mentions) => onChange({ query, mentions })} error={error} testID={`${testID}-query`} />
      <Select label="Can use" hint={scope.hint} options={SCOPES.map((s) => ({ value: s.value, label: s.label, detail: s.hint }))} value={task.scope} onChange={(v) => onChange({ scope: v as TaskScope })} testID={`${testID}-scope`} />
      <Select
        label={ANSWER_FROM.label}
        hint={ANSWER_FROM.hint(task.notebookId !== null)}
        options={notebookChoices(notebooks, task.notebookId, { value: ANY, label: ANSWER_FROM.any })}
        value={task.notebookId === null ? ANY : String(task.notebookId)}
        onChange={(v) => onChange({ notebookId: v === ANY ? null : Number(v) })}
        testID={`${testID}-notebook`}
      />
      <Select
        label={SAVE_RESULT_TO.label}
        hint={SAVE_RESULT_TO.hint(task.saveToNotebookId !== null)}
        options={notebookChoices(notebooks, task.saveToNotebookId, { value: NONE, label: SAVE_RESULT_TO.none })}
        value={task.saveToNotebookId === null ? NONE : String(task.saveToNotebookId)}
        onChange={(v) => onChange({ saveToNotebookId: v === NONE ? null : Number(v) })}
        testID={`${testID}-save-to`}
      />
      <Pressable accessibilityRole="button" accessibilityLabel={`Advanced settings of task ${index + 1}`} aria-expanded={advanced} onPress={() => setAdvanced((v) => !v)} style={st.link} testID={`${testID}-advanced`}>
        <Icon name={advanced ? "down" : "forward"} size={16} />
        <Text variant="small" tone="muted">
          Advanced
        </Text>
      </Pressable>
      {advanced ? (
        <View style={st.advanced}>
          <NumberField label="Max retries" optional min={0} max={RETRIES_MAX} placeholder="2 retries" value={task.maxRetries} onChange={(maxRetries) => onChange({ maxRetries })} hint={`0–${RETRIES_MAX}; blank uses the automation's setting.`} wrapStyle={st.grow} testID={`${testID}-retries`} />
          <NumberField label="Time limit (seconds)" optional min={1} max={TIMEOUT_MAX_SECONDS} placeholder="600 seconds" value={task.timeoutSeconds} onChange={(timeoutSeconds) => onChange({ timeoutSeconds })} hint={`Up to ${TIMEOUT_MAX_SECONDS.toLocaleString()} (24 hours); blank uses the automation's.`} wrapStyle={st.grow} testID={`${testID}-timeout`} />
        </View>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  card: { gap: space[3], padding: space[3], borderRadius: radius.md, borderWidth: 1, borderColor: c.border, backgroundColor: c.card },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space[2] },
  tools: { flexDirection: "row", alignItems: "center" },
  link: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: TOUCH - 8, alignSelf: "flex-start" },
  advanced: { flexDirection: "row", flexWrap: "wrap", gap: space[3] },
  grow: { flexGrow: 1, flexBasis: 140 },
}));
