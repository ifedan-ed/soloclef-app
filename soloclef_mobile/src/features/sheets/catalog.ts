// Every sheet in the app, by name. Screens open one with openSheet(); the
// queue (ui/sheets/sheetQueue.ts) shows one at a time and SheetHost draws it.
// A sheet that holds a list or a long text (Add sources, the research menus,
// versions, a passage, a picture) is `tall` (TALL below), so the list has the
// room instead of growing the sheet as it loads.
import type { ComponentProps } from "react";

import { sheets } from "../../ui/sheets/sheetQueue";
import type { SheetDefinition } from "../../ui/sheets/SheetHost";
import { DeleteAccountSheet } from "../account/DeleteAccountSheet";
import { CreateKeySheet } from "../apiAccess/CreateKeySheet";
import { SignOutSheet } from "../auth/SignOutSheet";
import { ChangeServerSheet } from "../server/ChangeServerSheet";
import { InboxItemMenuSheet } from "../inbox/InboxItemMenuSheet";
import { NotebookCardMenuSheet } from "../notebooks/home/NotebookCardMenuSheet";
import { SelectTextSheet } from "../chat/SelectTextSheet";
import { ChatChangesSheet, CitationSheet, EditConfirmSheet, HitlEditSheet, MessageDetailsSheet, ModelSheet, PlusSheet, ToolsSheet } from "../chat/ChatSheets";
import { AutomationMenuSheet } from "../automations/AutomationMenuSheet";
import { TimezoneSheet } from "../automations/builder/TimezoneSheet";
import { CreateAutomationSheet } from "../automations/CreateAutomationSheet";
import { NotebookMenuSheet } from "../notebooks/notebook/NotebookMenuSheet";
import { PromptActionsSheet, PromptFormSheet } from "../prompts/PromptSheets";
import { MemoryMenuSheet } from "../memory/MemoryMenuSheet";
import { NewNoteSheet } from "../notes/NewNoteSheet";
import { NoteActionsSheet } from "../notes/NoteActionsSheet";
import { ChooseSheet } from "./ChooseSheet";
import { ConfirmSheet } from "./ConfirmSheet";
import { ImageSheet } from "./ImageSheet";
import { TableSheet } from "./TableSheet";
import { AddSourcesSheet } from "../sources/AddSourcesSheet";
import { VersionsSheet } from "../sources/document/VersionsSheet";
import { ResearchModeSheet, ResearchSourcesSheet } from "../sources/research/ResearchSheets";
import { SourceMenuSheet } from "../sources/SourceMenuSheet";
import { GenerateSheet } from "../studio/GenerateSheet";
import { ActionConfirmSheet } from "./ActionConfirmSheet";
import { OutputMenuSheet } from "../studio/OutputMenuSheet";
import { ReportContentsSheet } from "../studio/ReportContentsSheet";
import { ResetFlashcardsSheet } from "../studio/ResetFlashcardsSheet";
import { ShareOutputSheet } from "../studio/ShareOutputSheet";
import { LogSheet } from "../settings/activity/LogSheet";
import { AddMailboxSheet } from "../settings/connectors/AddMailboxSheet";
import { McpServerSheet } from "../settings/connectors/McpServerSheet";
import { MailDraftEditSheet } from "../mailDrafts/MailDraftEditSheet";
import { CitedSourceSheet } from "./CitedSourceSheet";
import { SummarySheet } from "../chat/timeline/SummarySheet";

const CONTENTS = {
  "sign-out": SignOutSheet,
  // The sign-in screen's and More's Change server (features/server).
  "change-server": ChangeServerSheet,
  "delete-account": DeleteAccountSheet,
  "add-sources": AddSourcesSheet,
  "source-menu": SourceMenuSheet,
  "research-sources": ResearchSourcesSheet,
  "research-mode": ResearchModeSheet,
  "document-versions": VersionsSheet,
  generate: GenerateSheet,
  "output-menu": OutputMenuSheet,
  "share-output": ShareOutputSheet,
  "report-contents": ReportContentsSheet,
  "flashcards-reset": ResetFlashcardsSheet,
  "notebook-menu": NotebookMenuSheet,
  "notebook-card-menu": NotebookCardMenuSheet,
  plus: PlusSheet,
  tools: ToolsSheet,
  model: ModelSheet,
  citation: CitationSheet,
  // An email's or a connected app's citation: its label (ui/markdown/CitationChip.tsx).
  "cited-source": CitedSourceSheet,
  "chat-changes": ChatChangesSheet,
  // An Inbox item's long-press menu: Delete.
  "inbox-item-menu": InboxItemMenuSheet,
  // A confirmation on a sheet, never a system alert (plan §3.6).
  confirm: ConfirmSheet,
  // More → You (the account track).
  "create-key": CreateKeySheet,
  "prompt-form": PromptFormSheet,
  "prompt-actions": PromptActionsSheet,
  "note-actions": NoteActionsSheet,
  "note-new": NewNoteSheet,
  "memory-menu": MemoryMenuSheet,
  "message-details": MessageDetailsSheet,
  // An answer's workings: its steps and thoughts, live while it works (features/chat/timeline/SummarySheet.tsx).
  "turn-summary": SummarySheet,
  "edit-confirm": EditConfirmSheet,
  "hitl-edit": HitlEditSheet,
  image: ImageSheet,
  // A message as one plain text, to choose part of it with the phone's handles (features/chat/MessageActions.tsx).
  "select-text": SelectTextSheet,
  // A table from an answer or a note, full screen (ui/markdown/TableBlock.tsx).
  table: TableSheet,
  // Generic: one choice from a list (ui/Select.tsx).
  choose: ChooseSheet,
  // A yes before something, with the action run on the sheet (busy, its error kept): the automations'.
  "confirm-action": ActionConfirmSheet,
  // Automations (features/automations): an automation's actions, + on the tab, the timezone picker.
  "automation-menu": AutomationMenuSheet,
  "create-automation": CreateAutomationSheet,
  timezone: TimezoneSheet,
  // More → the settings pages: a log entry, a connector's account, an MCP server.
  log: LogSheet,
  "add-mailbox": AddMailboxSheet,
  "mcp-server": McpServerSheet,
  // A mail draft's editor, from its card in the chat or on Drafts waiting (features/mailDrafts).
  "mail-draft-edit": MailDraftEditSheet,
};

/** Sheets that take the tall height (88%): a list, a passage, a model list, a picture, an editor, a message to select from. */
const TALL: Set<keyof typeof CONTENTS> = new Set(["add-sources", "research-sources", "document-versions", "citation", "chat-changes", "hitl-edit", "image", "table", "select-text", "mail-draft-edit"]);

export type SheetKind = keyof typeof CONTENTS;

export const SHEET_CATALOG: Record<SheetKind, SheetDefinition> = Object.fromEntries(
  Object.entries(CONTENTS).map(([kind, Content]) => [kind, { Content: Content as SheetDefinition["Content"], tall: TALL.has(kind as SheetKind) }]),
) as Record<SheetKind, SheetDefinition>;

type PropsOf<K extends SheetKind> = ComponentProps<(typeof CONTENTS)[K]>["props"];

/** Open a sheet; one showing already goes first (the one-modal rule), and the keyboard goes down first (sheetQueue.ts). */
export function openSheet<K extends SheetKind>(kind: K, ...props: object extends PropsOf<K> ? [props?: PropsOf<K>] : [props: PropsOf<K>]): void {
  sheets.open(kind, props[0] as object | undefined);
}
