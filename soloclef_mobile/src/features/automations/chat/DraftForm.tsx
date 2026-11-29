// A pending draft's fields, editable on its card: name, description, what it
// does, when (the builder's schedule editor and time zone sheet; an event
// trigger read-only), what it may use, the notebook it answers from, the
// notebook its results are kept in, email, model and "ask first" tools.
// Create sends the drafted request with only these fields written into it
// (lib/draftFields.ts requestWithFields), so whatever the tool wrote that the
// card does not show is sent as drafted.
//
// The form's state is the card's alone: it starts from the draft when the
// card mounts and is never overwritten by a later read of the same draft, so
// the app's resync (a read every minute) cannot undo a person's edits.
//
// A moment after the person changes a field, the form keeps the edited
// request on the draft (onKeep, lib/draftAutosave.ts) over the version it
// stands on, so a change the chat is asked for afterwards starts from it.
import { useEffect, useState } from "react";
import { View } from "react-native";

import { Field } from "../../../ui/Field";
import { Notice } from "../../../ui/Notice";
import { Select } from "../../../ui/Select";
import { SwitchRow } from "../../../ui/SwitchRow";
import { Text } from "../../../ui/Text";
import { makeStyles } from "../../../ui/theme/ThemeProvider";
import { radius, space } from "../../../ui/theme/tokens";
import { useChatModel } from "../../chat/chatQueries";
import { AUTOSAVE_DELAY_MS, requestToKeep } from "../lib/draftAutosave";
import { useAccountScope } from "../../settings/account";
import { ScheduleEditor } from "../builder/ScheduleEditor";
import { notebookChoices, SCOPES } from "../builder/TaskCard";
import { withdrawnSentence } from "../lib/automationModel";
import { ANSWER_FROM, EMAIL_RESULT_LABEL, SAVE_RESULT_TO } from "../lib/reachWording";
import { DESCRIPTION_MAX, NAME_MAX, type BuilderSchedule } from "../lib/builderSchema";
import { draftFieldProblems, requestWithFields, type DraftFields, type DraftReach } from "../lib/draftFields";
import { useNotebookChoices } from "../queries";
import type { AutomationCreateRequest } from "../schemas";
import { DraftActions } from "./DraftActions";
import { eventWords, scheduleOf, withSchedule, type DraftFolder } from "./draftCardWords";
import { ModelFields } from "./ModelFields";
import type { DraftBusy, KeepState } from "./useAutomationDraft";

const NONE = "none";

export function DraftForm({ request, version, initial, folders, busy, keepState, onCreate, onDiscard, onKeep, testID }: {
  /** The drafted request, as the server holds it. */
  request: AutomationCreateRequest;
  /** Its version when the form started; undefined from a server that keeps no edits. */
  version: string | undefined;
  /** Whether the edits are kept on the draft yet. */
  keepState: KeepState;
  /** Keeps an edited request over a version; resolves to the version kept, or undefined. */
  onKeep: (request: AutomationCreateRequest, version: string) => Promise<string | undefined>;
  /** draftFields(request): the caller has checked the draft is one the card can edit. */
  initial: DraftFields;
  folders: readonly DraftFolder[];
  busy: DraftBusy;
  onCreate: (request: AutomationCreateRequest) => void;
  onDiscard: () => void;
  testID: string;
}) {
  const st = useStyles();
  const { accountId } = useAccountScope();
  const chat = useChatModel({ accountId });
  const notebooks = useNotebookChoices();
  const [fields, setFields] = useState(initial);
  // The schedule editor keeps its own mode (simple picker or expression):
  // the expression it makes is read into the trigger when the fields are used.
  const [schedule, setSchedule] = useState<BuilderSchedule | null>(() => (initial.trigger.kind === "schedule" ? scheduleOf(initial.trigger.cron) : null));
  // The version the fields stand on, and the request kept with it: the draft
  // when the form started, then what this form last kept.
  const [kept, setKept] = useState({ version, request });
  // A field the person changed: opening a card never rewrites the draft.
  const [touched, setTouched] = useState(false);
  const patch = (next: Partial<DraftFields>) => {
    setTouched(true);
    setFields((prev) => ({ ...prev, ...next }));
  };

  const current = withSchedule(fields, schedule);
  const problems = draftFieldProblems(current);
  // A chosen model the menu no longer lists is refused by the server: ModelFields says so, and Create waits for another choice.
  const withdrawn = withdrawnSentence(chat.choice, current.model);
  const scope = SCOPES.find((s) => s.value === current.reach) ?? SCOPES[0];
  const edited = requestWithFields(request, current);
  const toKeep = kept.version ? requestToKeep(kept.request, edited, touched, problems) : null;
  const keepKey = toKeep ? JSON.stringify(toKeep) : null;
  useEffect(() => {
    if (!toKeep || !kept.version || busy !== null) return;
    const base = kept.version;
    const timer = setTimeout(() => {
      void onKeep(toKeep, base).then((version) => {
        if (version) setKept({ version, request: toKeep });
      });
    }, AUTOSAVE_DELAY_MS);
    return () => clearTimeout(timer);
    // keepKey stands for toKeep's content: a new object of the same content is not a change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keepKey, kept.version, busy]);

  return (
    <View style={st.form} testID={`${testID}-form`}>
      <Field label="Name" value={fields.name} onChangeText={(name) => patch({ name })} maxLength={NAME_MAX} testID={`${testID}-name`} />
      <Field label="Description" optional multiline maxLines={4} value={fields.description} onChangeText={(description) => patch({ description })} maxLength={DESCRIPTION_MAX} testID={`${testID}-description`} />
      <Field label="What it does" multiline maxLines={8} value={fields.task} onChangeText={(task) => patch({ task })} hint="What the assistant is asked each time it runs." testID={`${testID}-task`} />

      <View style={st.group}>
        <Text variant="label" accessibilityRole="header">
          When
        </Text>
        {current.trigger.kind === "schedule" && schedule ? (
          <ScheduleEditor
            schedule={schedule}
            timezone={current.trigger.timezone}
            onScheduleChange={(next) => {
              setTouched(true);
              setSchedule(next);
            }}
            onTimezoneChange={(timezone) => {
              setTouched(true);
              setFields((prev) => (prev.trigger.kind === "schedule" ? { ...prev, trigger: { ...prev.trigger, timezone } } : prev));
            }}
            testID={`${testID}-schedule`}
          />
        ) : current.trigger.kind === "event" ? (
          <View style={st.readOnly} testID={`${testID}-event`}>
            <Text variant="small">{eventWords(current.trigger.folderId, folders)}</Text>
            <Text variant="caption" tone="muted">
              To change when it runs, ask in the chat.
            </Text>
          </View>
        ) : null}
      </View>

      <Select label="Can use" hint={scope.hint} options={SCOPES.map((s) => ({ value: s.value, label: s.label, detail: s.hint }))} value={current.reach} onChange={(v) => patch({ reach: v as DraftReach })} testID={`${testID}-reach`} />
      <Select
        label={ANSWER_FROM.label}
        hint={ANSWER_FROM.hint(current.notebookId !== null)}
        options={notebookChoices(notebooks.data, current.notebookId, { value: NONE, label: ANSWER_FROM.any })}
        value={current.notebookId === null ? NONE : String(current.notebookId)}
        onChange={(v) => patch({ notebookId: v === NONE ? null : Number(v) })}
        testID={`${testID}-notebook`}
      />
      <Select
        label={SAVE_RESULT_TO.label}
        hint={SAVE_RESULT_TO.hint(current.saveToNotebookId !== null)}
        options={notebookChoices(notebooks.data, current.saveToNotebookId, { value: NONE, label: SAVE_RESULT_TO.none })}
        value={current.saveToNotebookId === null ? NONE : String(current.saveToNotebookId)}
        onChange={(v) => patch({ saveToNotebookId: v === NONE ? null : Number(v) })}
        testID={`${testID}-save-to`}
      />
      <SwitchRow label={EMAIL_RESULT_LABEL} detail="Each run's result goes to your account's email." value={current.emailResult} onChange={(emailResult) => patch({ emailResult })} testID={`${testID}-email`} />
      <ModelFields chatModel={chat.choice} loading={chat.loading} value={{ chat: current.model }} onChange={(next) => patch({ model: next.chat })} testID={`${testID}-model`} />
      <SwitchRow
        label="Run tools that ask first without asking"
        detail="Off, a tool that asks for your approval is refused and the run can stall."
        value={current.unattended}
        onChange={(unattended) => patch({ unattended })}
        testID={`${testID}-unattended`}
      />

      {problems.length ? (
        <Notice kind="warning" testID={`${testID}-problems`}>
          {problems.join(" ")}
        </Notice>
      ) : null}
      <DraftActions busy={busy} blocked={problems[0] ?? withdrawn} onCreate={() => onCreate(edited)} onDiscard={onDiscard} testID={testID} />
      {keepState !== "idle" ? (
        <Text variant="caption" tone="muted" accessibilityLiveRegion="polite" testID={`${testID}-kept`}>
          {keepState === "saving" ? "Saving…" : "Changes saved"}
        </Text>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  form: { gap: space[4] },
  group: { gap: space[2] },
  readOnly: { gap: 2, padding: space[3], borderRadius: radius.md, backgroundColor: c.muted },
}));
