// A mail draft's editor: the web card's Edit (soloclef_web
// features/mail-draft-confirm/ui/draft-editor.tsx) on a sheet of its own, so
// the fields have the room and the keyboard handling of a sheet (ui/sheets/
// Sheet.tsx) wherever the card is drawn, in the chat or on Drafts waiting.
//
// It edits the recipients, the subject, the text, and which files the
// message keeps (a file can be taken off, never put on). The sender is shown,
// not editable. Saving sends nothing: the card underneath shows the saved
// draft with a new go-ahead, and Send there sends exactly that. A save the
// server refuses keeps the person's text here and says why; one refused
// because the draft can no longer be edited closes the sheet, and the card
// says why (useMailDraft's save, draftWords' editRefusal).
import { useRef, useState } from "react";
import { ScrollView, View } from "react-native";

import type { SheetContentProps } from "../../ui/sheets/SheetHost";
import { SheetHeader } from "../../ui/sheets/Sheet";
import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { IconButton } from "../../ui/IconButton";
import { DRAG_DISMISS } from "../../ui/KeyboardRoom";
import { Notice } from "../../ui/Notice";
import { Text } from "../../ui/Text";
import { TextField } from "../../ui/TextField";
import { makeStyles, useTheme } from "../../ui/theme/ThemeProvider";
import { gutter, radius, space } from "../../ui/theme/tokens";
import { fileSize } from "./draftWords";
import { keptFiles } from "./keptFiles";
import type { MailDraft } from "./mailDraftsApi";
import { formatRecipients, parseRecipients } from "./recipientText";
import type { DraftFields, SaveResult } from "./useMailDraft";

export type MailDraftEditProps = { draft: MailDraft; save: (fields: DraftFields) => Promise<SaveResult> };

export function MailDraftEditSheet({ props, close }: SheetContentProps<MailDraftEditProps>) {
  const st = useStyles();
  const { colors } = useTheme();
  const { draft, save } = props;
  const [to, setTo] = useState(() => formatRecipients(draft.to));
  const [cc, setCc] = useState(() => formatRecipients(draft.cc));
  const [bcc, setBcc] = useState(() => formatRecipients(draft.bcc));
  const [subject, setSubject] = useState(draft.subject);
  const [body, setBody] = useState(draft.body);
  // The files taken off, by what they are (keptFiles.ts says why not by position).
  const [removed, setRemoved] = useState<ReadonlySet<string>>(() => new Set());
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const scroll = useRef<ScrollView>(null);
  const shown = keptFiles(draft.attachments, removed);
  const from = draft.from.name ? `${draft.from.name} <${draft.from.email}>` : draft.from.email;

  const submit = async () => {
    if (saving) return;
    setSaving(true);
    setProblem(null);
    const result = await save({ to: parseRecipients(to), cc: parseRecipients(cc), bcc: parseRecipients(bcc), subject, body, removedFiles: removed });
    setSaving(false);
    if (result.outcome === "editing") {
      setProblem(result.message);
      // Save is at the foot of the sheet and the reason at its head: brought into view, or it goes unread.
      scroll.current?.scrollTo({ y: 0, animated: true });
    } else close();
  };

  const recipients = [
    { key: "to", label: "To", value: to, set: setTo },
    { key: "cc", label: "Cc", value: cc, set: setCc },
    { key: "bcc", label: "Bcc", value: bcc, set: setBcc },
  ];

  return (
    <View style={st.tall}>
      <SheetHeader title="Edit draft" onClose={() => close()} testID="mail-draft-edit" />
      <ScrollView ref={scroll} contentContainerStyle={st.pad} keyboardShouldPersistTaps="handled" keyboardDismissMode={DRAG_DISMISS}>
        {problem ? (
          <Notice kind="error" testID="mail-draft-edit-problem">
            {problem}
          </Notice>
        ) : null}
        <View style={st.from}>
          <Text variant="caption" tone="muted" style={st.fromLabel}>
            From
          </Text>
          <Text variant="small" style={st.fill}>
            {from}
          </Text>
        </View>
        {recipients.map((field) => (
          // Multiline so that every address stays in view as it wraps, as on
          // the card; a line break typed in separates addresses like a comma.
          <TextField
            key={field.key}
            label={field.label}
            value={field.value}
            onChangeText={field.set}
            placeholder={field.key === "to" ? "name@example.com, Name <name@example.com>" : undefined}
            multiline
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            editable={!saving}
            inputStyle={st.short}
            testID={`mail-draft-edit-${field.key}`}
          />
        ))}
        {/* Wraps like the recipients so a long subject is read whole, but a
            subject is one line: Return ends it, and a pasted break is a space. */}
        <TextField
          label="Subject"
          value={subject}
          onChangeText={(text) => setSubject(text.replace(/\r?\n/g, " "))}
          multiline
          submitBehavior="blurAndSubmit"
          returnKeyType="done"
          editable={!saving}
          inputStyle={st.short}
          testID="mail-draft-edit-subject"
        />
        <TextField label="Message" value={body} onChangeText={setBody} multiline editable={!saving} inputStyle={st.body} testID="mail-draft-edit-body" />
        {shown.length > 0 ? (
          <View style={st.files}>
            <Text variant="caption" tone="muted">
              {shown.length === 1 ? "1 attachment" : `${shown.length} attachments`}
            </Text>
            {shown.map(({ file, index, key }) => (
              <View key={`${index}:${key}`} style={[st.file, { borderColor: colors.border }]}>
                <Icon name="file" size={14} color={colors.mutedFg} />
                <Text variant="small" style={st.fill}>{`${file.name}  ${fileSize(file.size)}`}</Text>
                <IconButton
                  icon="close"
                  label={`Remove ${file.name}`}
                  onPress={() => setRemoved((now) => new Set(now).add(key))}
                  disabled={saving}
                  size={18}
                  testID={`mail-draft-edit-remove-${index}`}
                />
              </View>
            ))}
          </View>
        ) : null}
        <View style={st.actions}>
          <Button kind="ghost" label="Cancel" onPress={() => close()} disabled={saving} testID="mail-draft-edit-cancel" />
          <Button label="Save" icon="save" onPress={() => void submit()} busy={saving} disabled={saving} testID="mail-draft-edit-save" />
        </View>
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles(() => ({
  tall: { flex: 1, minHeight: 0 },
  pad: { paddingHorizontal: gutter, paddingVertical: space[3], gap: space[3] },
  from: { flexDirection: "row", gap: space[3], alignItems: "baseline" },
  fromLabel: { width: 40 },
  fill: { flex: 1, minWidth: 0 },
  // A recipient line or the subject: one line tall until it wraps.
  short: { minHeight: 44 },
  body: { minHeight: 200 },
  files: { gap: space[2] },
  file: { flexDirection: "row", alignItems: "center", gap: space[2], borderWidth: 1, borderRadius: radius.sm, paddingLeft: space[2] },
  actions: { flexDirection: "row", gap: space[2], justifyContent: "flex-end" },
}));
