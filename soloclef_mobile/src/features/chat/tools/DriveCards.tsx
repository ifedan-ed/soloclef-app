// Google Drive tool cards (plan §2.3 "Tool cards: Drive create and trash"):
// the web's create-file.tsx and trash-file.tsx. Creating a file asks for
// the account, the type (Doc or Sheet) and the folder, shows the name and
// content, and offers Edit (the name and content, on the edit sheet);
// trashing shows the file and offers "Also remove from knowledge base".
// Then the result cards: created (with Open in Google Drive), trashed,
// partial, not found, failed, permissions, authentication expired.
import * as WebBrowser from "expo-web-browser";
import { useMemo, useState } from "react";
import { Pressable, View } from "react-native";

import { allowedDecisions, type HitlDecision, type InterruptResult } from "../../../lib/chat/hitl";
import type { ToolCallPart } from "../../../lib/chat/parts";
import { Button } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { IconButton } from "../../../ui/IconButton";
import { sheets } from "../../../ui/sheets/sheetQueue";
import { Text } from "../../../ui/Text";
import { makeStyles, useTheme } from "../../../ui/theme/ThemeProvider";
import { radius, space } from "../../../ui/theme/tokens";
import { useHitl } from "../hitl/HitlContext";
import { usePhase } from "../hitl/usePhase";
import { CardButtons, CardDivider, CardFrame, CardHead, CardSection } from "./CardFrame";

type Account = { id: number; name: string; auth_expired?: boolean };
type CreateContext = { accounts?: Account[]; supported_types?: string[]; parent_folders?: Record<number, { folder_id: string; name: string }[]>; error?: string };
type TrashContext = { account?: Account; file?: { file_id: string; name: string; mime_type: string; web_view_link: string }; error?: string };

const FILE_TYPE_LABELS: Record<string, string> = { google_doc: "Google Doc", google_sheet: "Google Sheet" };
const MIME_LABELS: Record<string, string> = { "application/vnd.google-apps.document": "Google Doc", "application/vnd.google-apps.spreadsheet": "Google Sheet", "application/vnd.google-apps.presentation": "Google Slides" };

const openLink = (url: string) => sheets.whenClear(() => void WebBrowser.openBrowserAsync(url).catch(() => {}));

/** A row of choices, one on (an account, a file type, a folder). */
function Choice<T extends string>({ label, options, value, onChange, testID }: { label: string; options: { value: T; label: string; disabled?: boolean }[]; value: T | ""; onChange: (v: T) => void; testID: string }) {
  const st = useStyles();
  const { colors } = useTheme();
  return (
    <View style={{ gap: space[1] }}>
      <Text variant="caption" tone="muted">
        {label}
      </Text>
      <View style={st.choices} accessibilityRole="radiogroup" accessibilityLabel={label}>
        {options.map((o) => {
          const on = o.value === value;
          return (
            <Pressable key={o.value} disabled={o.disabled} onPress={() => onChange(o.value)} accessibilityRole="radio" aria-checked={on} aria-disabled={!!o.disabled} accessibilityLabel={o.label} style={[st.chip, { borderColor: on ? colors.brand : colors.border, backgroundColor: on ? colors.muted : colors.card, opacity: o.disabled ? 0.5 : 1 }]} testID={`${testID}-${o.value}`}>
              <Text variant="caption" numberOfLines={1}>
                {o.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function DriveCreateApproval({ part, result, onDecision, busy }: { part: ToolCallPart; result: InterruptResult; onDecision: (d: HitlDecision) => void; busy?: boolean }) {
  const hitl = useHitl();
  const { phase, setProcessing, setRejected } = usePhase(result);
  const args = (result.action_requests[0]?.args ?? part.args) as { name?: string; file_type?: string; content?: string };
  const context = (result.context ?? {}) as CreateContext;
  const accounts = context.accounts ?? [];
  const valid = accounts.filter((a) => !a.auth_expired);
  const [account, setAccount] = useState<string>(valid.length === 1 ? String(valid[0].id) : "");
  const [fileType, setFileType] = useState<string>(args.file_type ?? "google_doc");
  const [folder, setFolder] = useState<string>("__root__");
  const [edits, setEdits] = useState<{ name: string; content: string } | null>(null);
  const folders = useMemo(() => (account ? (context.parent_folders?.[Number(account)] ?? []) : []), [account, context.parent_folders]);
  const allowed = allowedDecisions(result);
  const label = FILE_TYPE_LABELS[fileType] ?? FILE_TYPE_LABELS[args.file_type ?? ""] ?? "Google Drive file";
  const name = edits?.name ?? args.name ?? "";
  const canApprove = !!account && name.trim().length > 0;
  const approve = () => {
    if (phase !== "pending" || !canApprove || !allowed.includes("approve")) return;
    setProcessing();
    onDecision({
      type: edits ? "edit" : "approve",
      edited_action: { name: result.action_requests[0]?.name ?? part.toolName, args: { ...args, ...(edits ? { name: edits.name, content: edits.content } : {}), file_type: fileType, connector_id: account ? Number(account) : null, parent_folder_id: folder === "__root__" ? null : folder } },
    });
  };
  const title = phase === "rejected" ? `${label} rejected` : phase === "processing" || phase === "complete" ? `${label} approved` : `Create ${label}`;
  const subtitle = phase === "processing" ? (edits ? "Creating the file with your changes…" : "Creating the file…") : phase === "complete" ? (edits ? "File created with your changes" : "File created") : phase === "rejected" ? "File creation was cancelled" : "Needs your approval to go ahead";
  return (
    <CardFrame testID="drive-create">
      <CardHead
        icon="drive"
        title={title}
        subtitle={subtitle}
        testID="drive-create-head"
        right={
          phase === "pending" && allowed.includes("edit") && hitl ? (
            <IconButton icon="edit" label="Edit the name and content" onPress={() => hitl.openEdit({ title: name, content: edits?.content ?? args.content ?? "", toolName: label, onSave: (t, c) => setEdits({ name: t, content: c }) })} testID="drive-create-edit" />
          ) : undefined
        }
      />
      {phase === "pending" ? (
        <>
          <CardDivider />
          <CardSection>
            {context.error ? (
              <Text variant="small" tone="danger">
                {context.error}
              </Text>
            ) : (
              <>
                {accounts.length ? <Choice label="Google Drive account *" options={accounts.map((a) => ({ value: String(a.id), label: a.auth_expired ? `${a.name} (expired, retry after re-auth)` : a.name, disabled: !!a.auth_expired }))} value={account} onChange={setAccount} testID="drive-account" /> : null}
                <Choice label="File type *" options={[{ value: "google_doc", label: "Google Doc" }, { value: "google_sheet", label: "Google Sheet" }]} value={fileType} onChange={setFileType} testID="drive-type" />
                {account ? <Choice label="Parent folder" options={[{ value: "__root__", label: "Drive root" }, ...folders.map((f) => ({ value: f.folder_id, label: f.name }))]} value={folder} onChange={setFolder} testID="drive-folder" /> : null}
                {account && folders.length === 0 ? (
                  <Text variant="caption" tone="muted">
                    No folders found. The file will be created at the Drive root.
                  </Text>
                ) : null}
              </>
            )}
          </CardSection>
        </>
      ) : null}
      <CardDivider />
      <CardSection>
        {name ? <Text variant="label">{name}</Text> : null}
        {(edits?.content ?? args.content) != null ? (
          <Text variant="small" tone="muted" numberOfLines={6}>
            {String(edits?.content ?? args.content)}
          </Text>
        ) : null}
      </CardSection>
      {phase === "pending" ? (
        <>
          <CardDivider />
          <CardButtons>
            {allowed.includes("approve") ? <Button small label="Approve" feelAs="approve" disabled={!canApprove} busy={busy} onPress={approve} testID="hitl-approve" /> : null}
            {allowed.includes("reject") ? <Button small kind="ghost" label="Reject" disabled={busy} onPress={() => { setRejected(); onDecision({ type: "reject", message: "User rejected the action." }); }} testID="hitl-reject" /> : null}
          </CardButtons>
        </>
      ) : null}
    </CardFrame>
  );
}

export function DriveTrashApproval({ part, result, onDecision, busy }: { part: ToolCallPart; result: InterruptResult; onDecision: (d: HitlDecision) => void; busy?: boolean }) {
  const { colors } = useTheme();
  const { phase, setProcessing, setRejected } = usePhase(result);
  const [fromKb, setFromKb] = useState(false);
  const context = (result.context ?? {}) as TrashContext;
  const account = context.account;
  const file = context.file;
  const kind = file?.mime_type ? (MIME_LABELS[file.mime_type] ?? "File") : "File";
  const approve = () => {
    if (phase !== "pending") return;
    setProcessing();
    onDecision({ type: "approve", edited_action: { name: result.action_requests[0]?.name ?? part.toolName, args: { file_id: file?.file_id, connector_id: account?.id, delete_from_kb: fromKb } } });
  };
  const title = phase === "rejected" ? "Google Drive file deletion rejected" : phase === "processing" || phase === "complete" ? "Google Drive file deletion approved" : "Delete Google Drive file";
  const subtitle = phase === "processing" ? "Trashing the file…" : phase === "complete" ? "File trashed" : phase === "rejected" ? "File deletion was cancelled" : "Needs your approval to go ahead";
  return (
    <CardFrame testID="drive-trash">
      <CardHead icon="drive" title={title} subtitle={subtitle} testID="drive-trash-head" />
      {phase !== "rejected" ? (
        <>
          <CardDivider />
          <CardSection>
            {context.error ? (
              <Text variant="small" tone="danger">
                {context.error}
              </Text>
            ) : (
              <>
                {account ? (
                  <View>
                    <Text variant="caption" tone="muted">
                      Google Drive account
                    </Text>
                    <Text variant="small">{account.name}</Text>
                  </View>
                ) : null}
                {file ? (
                  <View style={{ gap: 2 }}>
                    <Text variant="caption" tone="muted">
                      File to trash
                    </Text>
                    <Text variant="label">{file.name}</Text>
                    <Text variant="caption" tone="muted">
                      {kind}
                    </Text>
                    {file.web_view_link ? <Button small kind="ghost" icon="openOutside" label="Open in Drive" onPress={() => openLink(file.web_view_link)} testID="drive-trash-open" /> : null}
                  </View>
                ) : null}
              </>
            )}
          </CardSection>
        </>
      ) : null}
      {phase === "pending" ? (
        <>
          <CardDivider />
          <CardSection>
            <Text variant="caption" tone="muted">
              The file will be moved to Google Drive&apos;s trash. You can restore it from the trash within 30 days.
            </Text>
            <Pressable onPress={() => setFromKb((v) => !v)} accessibilityRole="checkbox" aria-checked={fromKb} accessibilityLabel="Also remove from knowledge base" style={{ flexDirection: "row", gap: space[2], alignItems: "flex-start", minHeight: 44 }} testID="drive-trash-kb">
              <Icon name={fromKb ? "checked" : "unchecked"} size={20} color={fromKb ? colors.brandText : colors.mutedFg} />
              <View style={{ flex: 1 }}>
                <Text variant="small">Also remove from knowledge base</Text>
                <Text variant="caption" tone="muted">
                  This permanently deletes the file from your knowledge base (it cannot be undone).
                </Text>
              </View>
            </Pressable>
          </CardSection>
          <CardDivider />
          <CardButtons>
            <Button small label="Approve" feelAs="approve" busy={busy} onPress={approve} testID="hitl-approve" />
            <Button small kind="ghost" label="Reject" disabled={busy} onPress={() => { setRejected(); onDecision({ type: "reject", message: "User rejected the action." }); }} testID="hitl-reject" />
          </CardButtons>
        </>
      ) : null}
    </CardFrame>
  );
}

/** The result card of either Drive tool. Rejected draws nothing (the approval card says so). */
export function DriveResult({ part }: { part: ToolCallPart }) {
  const r = (part.result ?? {}) as Record<string, unknown>;
  const status = r.status;
  const message = typeof r.message === "string" ? r.message : undefined;
  if (status === "rejected") return null;
  if (status === "auth_error") return <CardFrame testID="drive-result"><CardHead icon="warning" tone="danger" title="Google Drive authentication expired" subtitle={message} /></CardFrame>;
  if (status === "insufficient_permissions") return <CardFrame testID="drive-result"><CardHead icon="warning" tone="danger" title="Additional Google Drive permissions required" subtitle={message} /></CardFrame>;
  if (status === "not_found") return <CardFrame testID="drive-result"><CardHead icon="warning" tone="muted" title="File not found" subtitle={message} /></CardFrame>;
  if (status === "error") return <CardFrame testID="drive-result"><CardHead icon="warning" tone="danger" title={part.toolName === "delete_google_drive_file" ? "Failed to delete file" : "Failed to create Google Drive file"} subtitle={message} /></CardFrame>;
  if (status === "success" && typeof r.warning === "string") return <CardFrame testID="drive-result"><CardHead icon="warning" title="Partial success" subtitle={[message, r.warning].filter(Boolean).join(" ")} /></CardFrame>;
  if (status === "success" && part.toolName === "delete_google_drive_file") {
    return <CardFrame testID="drive-result"><CardHead icon="drive" title={message ?? "File moved to trash"} subtitle={r.deleted_from_kb ? "Also removed from knowledge base" : undefined} /></CardFrame>;
  }
  if (status === "success") {
    const link = typeof r.web_view_link === "string" ? r.web_view_link : null;
    return (
      <CardFrame testID="drive-result">
        <CardHead icon="drive" title={message ?? "Google Drive file created"} subtitle={typeof r.name === "string" ? r.name : undefined} />
        {link ? (
          <>
            <CardDivider />
            <CardButtons>
              <Button small kind="ghost" icon="openOutside" label="Open in Google Drive" onPress={() => openLink(link)} testID="drive-result-open" />
            </CardButtons>
          </>
        ) : null}
      </CardFrame>
    );
  }
  return null;
}

const useStyles = makeStyles(() => ({
  choices: { flexDirection: "row", flexWrap: "wrap", gap: space[1] },
  chip: { minHeight: 32, paddingHorizontal: space[3], borderRadius: radius.pill, borderWidth: 1, justifyContent: "center", maxWidth: 240 },
}));
