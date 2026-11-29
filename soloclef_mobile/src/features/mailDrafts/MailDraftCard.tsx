// A mail draft's card on the phone: the web's MailDraftCard
// (soloclef_web/features/mail-draft-confirm) drawn natively. It shows the
// stored draft the server returns, never anything a model said about it,
// and is the only way the message is sent: a press on Send, with the
// server's go-ahead for this exact content, after every unusual point has
// been ticked. Everything in a draft is drawn as plain text. Edit opens the
// draft's editor on a sheet (MailDraftEditSheet).
import { ActivityIndicator, View } from "react-native";

import { openSheet } from "../sheets/catalog";
import { Button } from "../../ui/Button";
import { Checkbox } from "../../ui/Checkbox";
import { Icon } from "../../ui/Icon";
import { Notice } from "../../ui/Notice";
import { Text } from "../../ui/Text";
import { makeStyles, useTheme } from "../../ui/theme/ThemeProvider";
import { radius, space } from "../../ui/theme/tokens";
import { fileSize, statusWords, unusualSentence } from "./draftWords";
import type { DraftAddress, MailDraft } from "./mailDraftsApi";
import { type SettledOutcome, useMailDraft } from "./useMailDraft";

const address = (a: DraftAddress) => (a.name ? `${a.name} <${a.email}>` : a.email);

export function MailDraftCard({ draftId, onSettled, testID }: { draftId: string; onSettled?: (outcome: SettledOutcome) => void; testID: string }) {
  const st = useStyles();
  const { colors } = useTheme();
  const { state, points, ticked, allTicked, toggle, send, save, discard } = useMailDraft(draftId, onSettled);

  if (state.phase === "loading") {
    return (
      <View style={[st.card, st.row]} testID={`${testID}-loading`}>
        <ActivityIndicator size="small" color={colors.mutedFg} />
        <Text tone="muted" variant="small">
          Loading the draft…
        </Text>
      </View>
    );
  }
  if (state.phase === "unavailable") {
    return (
      <View style={[st.card, st.row]} testID={`${testID}-unavailable`}>
        <Icon name="mail" size={18} color={colors.mutedFg} />
        <Text tone="muted" variant="small" style={st.fill}>
          {"This draft can't be shown. It may have been removed with its mailbox."}
        </Text>
      </View>
    );
  }

  const { view, busy, notice } = state;
  const { draft, confirmation } = view;
  const canAct = draft.status === "pending" || draft.status === "failed";
  const sending = busy === "send" || draft.status === "sending";
  const words = statusWords(draft.status);
  const outside = new Set(draft.outside_thread.map((email) => email.toLowerCase()));

  return (
    <View style={[st.card, !canAct && st.settled]} testID={testID}>
      <View style={st.head}>
        <Icon name="mail" size={18} color={colors.mutedFg} />
        <View style={st.fill}>
          <Text variant="label" tone={draft.status === "failed" ? "danger" : "default"} accessibilityRole="header">
            {words.title}
          </Text>
          <Text variant="caption" tone="muted">
            {busy === "send" ? "Sending…" : words.subtitle}
          </Text>
          {draft.status === "failed" && draft.failure ? (
            <Text variant="caption" tone="danger">
              {draft.failure}
            </Text>
          ) : null}
          {canAct && draft.blocked ? (
            <Text variant="caption" tone="danger" testID={`${testID}-blocked`}>
              {draft.blocked}
            </Text>
          ) : null}
        </View>
      </View>
      {notice ? (
        <Notice kind={notice.tone === "error" ? "error" : "warning"} testID={`${testID}-notice`}>
          {notice.message}
        </Notice>
      ) : null}

      <View style={st.section}>
        <Field label="From" value={`${address(draft.from)}${draft.account.label && draft.account.label !== draft.from.email ? ` · ${draft.account.label}` : ""}`} />
        <Recipients label="To" list={draft.to} outside={outside} />
        <Recipients label="Cc" list={draft.cc} outside={outside} />
        <Recipients label="Bcc" note="Hidden from the other recipients" list={draft.bcc} outside={outside} />
        {canAct && outside.size > 0 ? <Notice kind="warning">{"Some recipients weren't in the conversation you're replying to. Check them before sending."}</Notice> : null}
      </View>

      <View style={st.section}>
        {draft.reply_to ? (
          <Text variant="caption" tone="muted">
            {`Reply to “${draft.reply_to.subject}” from ${draft.reply_to.from}`}
          </Text>
        ) : null}
        <Text variant="label" tone={draft.subject ? "default" : "muted"} testID={`${testID}-subject`}>
          {draft.subject || "(no subject)"}
        </Text>
        {/* The body exactly as it will be sent: plain text, never markup. */}
        <View style={st.body}>
          <Text variant="small" tone={draft.body ? "default" : "muted"} selectable>
            {draft.body || "(no text)"}
          </Text>
        </View>
        <Attachments draft={draft} />
      </View>

      {canAct ? (
        <View style={st.section}>
          {confirmation && points.length > 0 ? (
            <View style={[st.unusual, { borderColor: colors.warningText }]} testID={`${testID}-unusual`}>
              <Text variant="label" tone="warning">
                This email is unusual. Check before sending.
              </Text>
              <Text variant="caption" tone="warning">
                Tick each point to confirm you mean it. Send stays off until every point is ticked.
              </Text>
              {points.map((point) => (
                // The box and its sentence side by side: the sentence can be
                // long (a list of addresses), which the Checkbox's own label
                // line would cut to one line.
                <View key={point.code} style={st.tick}>
                  <Checkbox
                    checked={ticked.has(point.code)}
                    onChange={(on) => toggle(point.code, on)}
                    label={unusualSentence(point)}
                    disabled={busy !== null || sending}
                    testID={`${testID}-unusual-${point.code}`}
                  />
                  {/* Read out with the box (its label); the box alone is the control. */}
                  <Text variant="caption" style={st.fill} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
                    {unusualSentence(point)}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}
          <View style={st.actions}>
            {confirmation ? (
              <Button
                label={points.length > 0 ? "Send anyway" : draft.status === "failed" ? "Send again" : "Send"}
                icon="send"
                onPress={() => void send()}
                busy={busy === "send"}
                disabled={busy !== null || sending || !allTicked}
                feelAs="send"
                small
                testID={`${testID}-send`}
              />
            ) : (
              <Text variant="caption" tone="muted">
                {"This draft can't be sent right now."}
              </Text>
            )}
            {/* Edit opens the editor on a sheet; the card keeps showing the stored
                draft, and after a save, the saved one with a new go-ahead. Only a
                server that sends the draft's content hash takes edits. */}
            {draft.content_hash ? (
              <Button
                label="Edit"
                icon="pencil"
                kind="outline"
                onPress={() => openSheet("mail-draft-edit", { draft, save })}
                disabled={busy !== null || sending}
                small
                testID={`${testID}-edit`}
              />
            ) : null}
            <Button label="Discard" kind="ghost" onPress={() => void discard()} busy={busy === "discard"} disabled={busy !== null || sending} feelAs="delete" small testID={`${testID}-discard`} />
          </View>
          {draft.status === "failed" ? (
            <Text variant="caption" tone="muted">
              Check your Sent folder first: if the message is there, it went out and sending again would send it twice.
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  const st = useStyles();
  return (
    <View style={st.field}>
      <Text variant="caption" tone="muted" style={st.fieldLabel}>
        {label}
      </Text>
      <Text variant="small" style={st.fill}>
        {value}
      </Text>
    </View>
  );
}

/** Every recipient in full; one outside the conversation replied to is flagged. An empty list is not drawn. */
function Recipients({ label, note, list, outside }: { label: string; note?: string; list: DraftAddress[]; outside: ReadonlySet<string> }) {
  const st = useStyles();
  if (list.length === 0) return null;
  return (
    <View style={st.field}>
      <Text variant="caption" tone="muted" style={st.fieldLabel}>
        {label}
      </Text>
      <View style={st.fill}>
        {list.map((a, index) => (
          // The server's order, never reordered.
          <Text key={`${index}:${a.email}`} variant="small">
            {address(a)}
            {outside.has(a.email.toLowerCase()) ? <Text variant="caption" tone="warning">{"  not in the original conversation"}</Text> : null}
          </Text>
        ))}
        {note ? (
          <Text variant="caption" tone="muted">
            {note}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/** Every file the message carries, with its size and where it came from: nothing folded away. */
function Attachments({ draft }: { draft: MailDraft }) {
  const st = useStyles();
  const { colors } = useTheme();
  if (draft.attachments.length === 0) {
    return (
      <Text variant="caption" tone="muted">
        No attachments
      </Text>
    );
  }
  return (
    <View style={st.files}>
      <Text variant="caption" tone="muted">
        {draft.attachments.length === 1 ? "1 attachment" : `${draft.attachments.length} attachments`}
      </Text>
      {draft.attachments.map((file, index) => (
        <View key={`${index}:${file.name}`} style={st.file}>
          <Icon name="file" size={14} color={colors.mutedFg} />
          <View style={st.fill}>
            <Text variant="small">{`${file.name}  ${fileSize(file.size)}`}</Text>
            {file.origin ? (
              <Text variant="caption" tone="muted">
                {file.origin}
              </Text>
            ) : null}
          </View>
        </View>
      ))}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  card: { borderWidth: 1, borderColor: c.border, borderRadius: radius.lg, padding: space[4], gap: space[3], backgroundColor: c.card },
  settled: { opacity: 0.8 },
  row: { flexDirection: "row", alignItems: "center", gap: space[2] },
  head: { flexDirection: "row", gap: space[3], alignItems: "flex-start" },
  fill: { flex: 1, minWidth: 0 },
  section: { gap: space[2], borderTopWidth: 1, borderTopColor: c.border, paddingTop: space[3] },
  field: { flexDirection: "row", gap: space[3] },
  fieldLabel: { width: 40, paddingTop: 2 },
  body: { borderWidth: 1, borderColor: c.border, borderRadius: radius.sm, padding: space[3], backgroundColor: c.bg },
  files: { gap: space[2] },
  file: { flexDirection: "row", gap: space[2], alignItems: "flex-start", borderWidth: 1, borderColor: c.border, borderRadius: radius.sm, padding: space[2] },
  unusual: { borderWidth: 1, borderRadius: radius.md, padding: space[3], gap: space[2] },
  tick: { flexDirection: "row", alignItems: "center", gap: space[1] },
  actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space[2] },
}));
