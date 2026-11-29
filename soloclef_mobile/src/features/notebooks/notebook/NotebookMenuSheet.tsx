// The notebook's … menu (plan §2.1; the web's notebook-menu.tsx): Configure
// chat, Customize notebook (its name and emoji), Copy notebook, Pin to
// featured, New notebook (the web header's Create), and Delete chat history.
// Each is a page of this sheet; a confirm happens on its page, never in a
// system alert; a choice runs once the sheet has gone. Every notebook is the
// account's own, so every row is offered. A notebook and its chat cannot be
// shared: only a finished Studio output can (studio/ShareOutputSheet.tsx).
import { router } from "expo-router";
import { useCallback, useState } from "react";
import { ScrollView, View } from "react-native";

import { errorMessage } from "../../../lib/api/errors";
import type { Notebook } from "../../../lib/api/models";
import { Button } from "../../../ui/Button";
import { ChoiceCards } from "../../../ui/ChoiceCards";
import { EmojiGrid } from "../../../ui/EmojiGrid";
import { ListRow } from "../../../ui/ListRow";
import { Segmented } from "../../../ui/Segmented";
import type { SheetContentProps } from "../../../ui/sheets/SheetHost";
import { SheetHeader } from "../../../ui/sheets/Sheet";
import { useSheetPages } from "../../../ui/sheets/SheetPages";
import { Text } from "../../../ui/Text";
import { TextField } from "../../../ui/TextField";
import { useToast } from "../../../ui/Toast";
import { makeStyles } from "../../../ui/theme/ThemeProvider";
import { space } from "../../../ui/theme/tokens";
import { useAccountScope } from "../../settings/account";
import { NOTEBOOK_ICONS, notebookIcon } from "../home/homeSections";
import { CHAT_INSTRUCTIONS_MAX_CHARS, TITLE_MAX_CHARS, useCreateNotebook, useNotebookActions, type NotebookActions } from "../notebookActions";
import { useNotebook, type Scope } from "./notebookQueries";

type Page = "menu" | "customize" | "configure" | "history";
/** A page the menu can open on straight away (the header's emoji and name open Customize). */
export type NotebookMenuPage = Page;

const GOALS = ["default", "learning_guide", "custom"] as const;
const GOAL_WORDS: Record<(typeof GOALS)[number], { label: string; description: string }> = {
  default: { label: "Default", description: "Best for general research and brainstorming." },
  learning_guide: { label: "Learning guide", description: "Helps you understand step by step instead of just giving answers." },
  custom: { label: "Custom", description: "Your own instructions for how to respond." },
};
const LENGTHS = ["default", "longer", "shorter"] as const;
const LENGTH_WORDS: Record<(typeof LENGTHS)[number], string> = { default: "Default", longer: "Longer", shorter: "Shorter" };

const openNotebook = (id: number) => router.push({ pathname: "/notebook/[id]", params: { id: String(id) } });

export function NotebookMenuSheet({ props, close }: SheetContentProps<{ notebookId: number; page?: NotebookMenuPage }>) {
  const st = useStyles();
  const toast = useToast();
  const { accountId } = useAccountScope();
  const scope: Scope = { accountId, notebookId: props.notebookId, focused: false };
  const notebook = useNotebook(scope).data;
  const actions = useNotebookActions(accountId);
  const pages = useSheetPages<Page>(props.page ?? "menu");
  const [copying, setCopying] = useState(false);
  const { create, creating } = useCreateNotebook(
    actions,
    useCallback((n: Notebook) => openNotebook(n.id), []),
    useCallback((e: unknown) => toast(errorMessage(e, "Couldn't create the notebook."), { error: true }), [toast]),
  );

  const onClose = () => close();
  const back = pages.depth > 1 ? pages.back : undefined;

  if (!notebook || !actions) {
    return (
      <View>
        <SheetHeader title="Notebook" onClose={onClose} testID="notebook-menu" />
        <Text tone="muted" style={st.body} testID="notebook-menu-gone">
          {notebook === undefined && actions ? "Opening the notebook…" : "This notebook is no longer here."}
        </Text>
      </View>
    );
  }
  const title = notebook.title || "Untitled notebook";

  if (pages.page === "customize") return <CustomizePage notebook={notebook} actions={actions} close={close} back={back} />;
  if (pages.page === "configure") return <ConfigurePage notebook={notebook} actions={actions} close={close} back={back} />;
  if (pages.page === "history") return <HistoryPage notebook={notebook} actions={actions} close={close} back={back} />;

  const copy = () => {
    if (copying) return;
    setCopying(true);
    close(() => {
      actions
        .copy(notebook)
        .then((made) => {
          toast("Notebook copied with its sources and notes.");
          openNotebook(made.id);
        })
        .catch((error: unknown) => toast(errorMessage(error, "Couldn't copy the notebook."), { error: true }));
    });
  };

  return (
    <View style={st.sheet}>
      <SheetHeader title={title} onClose={onClose} testID="notebook-menu" />
      <ScrollView>
        <ListRow icon="configure" label="Configure chat" detail="Conversational goal and response length" onPress={() => pages.push("configure")} testID="notebook-menu-configure" />
        <ListRow icon="palette" label="Customize notebook" detail="Its name and emoji" onPress={() => pages.push("customize")} testID="notebook-menu-customize" />
        <ListRow icon="copy" label="Copy notebook" detail="With its sources and notes" chevron={false} onPress={copy} testID="notebook-menu-copy" />
        <ListRow
          icon={notebook.featured ? "unpin" : "pin"}
          label={notebook.featured ? "Remove from featured" : "Pin to featured"}
          chevron={false}
          onPress={() => close(() => void actions.setFeatured(notebook.id, !notebook.featured))}
          testID="notebook-menu-feature"
        />
        <ListRow icon="plus" label="New notebook" chevron={false} onPress={() => (creating ? undefined : close(() => void create()))} testID="notebook-menu-new" />
        <ListRow icon="deleteChats" label="Delete chat history" danger onPress={() => pages.push("history")} testID="notebook-menu-history" />
      </ScrollView>
    </View>
  );
}

type PageProps = { notebook: Notebook; actions: NotebookActions; close: SheetContentProps["close"]; back?: () => void };

/** "Customize notebook": its name and emoji. Only what changed is sent (the web's rule): an unchanged name must not stop the notebook naming itself. */
function CustomizePage({ notebook, actions, close, back }: PageProps) {
  const st = useStyles();
  const [initial] = useState(() => ({ title: notebook.title, icon: notebookIcon(notebook) }));
  const [title, setTitle] = useState(initial.title);
  const [icon, setIcon] = useState(initial.icon);
  const next = title.trim();
  const changes: { title?: string; icon?: string } = {};
  if (next && next !== initial.title.trim()) changes.title = next;
  if (icon !== initial.icon) changes.icon = icon;
  const changed = !!changes.title || !!changes.icon;
  return (
    <View style={st.sheet}>
      <SheetHeader title="Customize notebook" onBack={back} onClose={() => close()} testID="notebook-menu-customize" />
      <ScrollView contentContainerStyle={st.body} keyboardShouldPersistTaps="handled">
        <Text variant="small" tone="muted">
          Its name and emoji, as they appear on the home and in the header.
        </Text>
        <TextField label="Notebook title" value={title} onChangeText={setTitle} maxLength={TITLE_MAX_CHARS} autoFocus returnKeyType="done" testID="customize-title" />
        <Text variant="label">Emoji</Text>
        <EmojiGrid value={icon} options={NOTEBOOK_ICONS} onChange={setIcon} label="Emoji" testID="customize-emoji" />
        <Button label="Save" disabled={!next || !changed} onPress={() => close(() => void actions.customize(notebook.id, changes))} testID="customize-save" />
        <Button label="Cancel" kind="ghost" onPress={back ?? (() => close())} testID="customize-cancel" />
      </ScrollView>
    </View>
  );
}

/** "Configure chat": how chats in this notebook answer, for every chat in it, from the next message. Needs the server now. */
function ConfigurePage({ notebook, actions, close, back }: PageProps) {
  const st = useStyles();
  const [goal, setGoal] = useState<Notebook["chat_goal"]>(notebook.chat_goal);
  const [instructions, setInstructions] = useState(notebook.chat_instructions ?? "");
  const [length, setLength] = useState<Notebook["response_length"]>(notebook.response_length);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const needsInstructions = goal === "custom" && !instructions.trim();
  const save = async () => {
    setSaving(true);
    setFailed(null);
    try {
      await actions.update(notebook.id, { chat_goal: goal, chat_instructions: instructions.trim() || null, response_length: length });
      close();
    } catch (error) {
      setFailed(errorMessage(error, "Couldn't save the chat settings."));
      setSaving(false);
    }
  };
  return (
    <View style={st.sheet}>
      <SheetHeader title="Configure chat" onBack={back} onClose={() => close()} testID="notebook-menu-configure" />
      <ScrollView contentContainerStyle={st.body} keyboardShouldPersistTaps="handled">
        <Text variant="small" tone="muted">
          How chats in this notebook answer. Applies from the next message.
        </Text>
        <Text variant="label">Conversational goal</Text>
        <ChoiceCards
          value={goal}
          onChange={setGoal}
          label="Conversational goal"
          testID="configure-goal"
          options={GOALS.map((value) => ({ value, label: GOAL_WORDS[value].label, description: GOAL_WORDS[value].description, testID: `configure-goal-${value}` }))}
        />
        {goal === "custom" ? (
          <TextField
            label="Custom instructions"
            value={instructions}
            onChangeText={setInstructions}
            maxLength={CHAT_INSTRUCTIONS_MAX_CHARS}
            multiline
            autoFocus
            placeholder="e.g. Answer as a pediatric attending teaching residents; cite guideline sections."
            testID="configure-instructions"
          />
        ) : null}
        <Text variant="label">Response length</Text>
        <Segmented value={length} onChange={setLength} label="Response length" testID="configure-length" options={LENGTHS.map((value) => ({ value, label: LENGTH_WORDS[value], testID: `configure-length-${value}` }))} />
        {failed ? (
          <Text tone="danger" accessibilityRole="alert" testID="configure-error">
            {failed}
          </Text>
        ) : null}
        <Button label="Save" busy={saving} disabled={needsInstructions} onPress={() => void save()} testID="configure-save" accessibilityHint={needsInstructions ? "Custom needs instructions first" : undefined} />
        <Button label="Cancel" kind="ghost" disabled={saving} onPress={back ?? (() => close())} testID="configure-cancel" />
      </ScrollView>
    </View>
  );
}

/** Confirm deleting this person's own chats in the notebook. */
function HistoryPage({ notebook, actions, close, back }: PageProps) {
  const st = useStyles();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const remove = async () => {
    setBusy(true);
    setFailed(null);
    try {
      await actions.deleteChatHistory(notebook.id);
      close(() => toast("Your chat history in this notebook was deleted."));
    } catch (error) {
      setFailed(errorMessage(error, "Couldn't delete the chat history."));
      setBusy(false);
    }
  };
  return (
    <View style={st.sheet}>
      <SheetHeader title="Delete chat history" onBack={back} onClose={() => close()} testID="notebook-menu-history" />
      <View style={st.body} accessibilityRole="alert">
        <Text tone="muted">This deletes the chats you started in this notebook. Chat history is private to you, so other people&apos;s chats, the sources, notes and Studio outputs stay. This can&apos;t be undone.</Text>
        {failed ? (
          <Text tone="danger" testID="history-error">
            {failed}
          </Text>
        ) : null}
        <Button label="Delete my chats" kind="destructive" feelAs="delete" busy={busy} onPress={() => void remove()} testID="history-confirm" />
        <Button label="Cancel" kind="ghost" disabled={busy} onPress={back ?? (() => close())} testID="history-cancel" />
      </View>
    </View>
  );
}

const useStyles = makeStyles(() => ({
  // A page's root gives way to the sheet's height, so its list scrolls instead of running off the screen.
  sheet: { flexShrink: 1 },
  body: { padding: space[4], gap: space[3] },
}));
