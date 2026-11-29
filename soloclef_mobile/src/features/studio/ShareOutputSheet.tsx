// Share publicly (plan §2.8): a read-only link to a finished output, as the
// web's share-dialog.tsx makes one. The warning sits above the button; the
// expiry is 7 days, 30 days or never; the link made is shown with Copy and
// Share… (the phone's share sheet, once this one has gone). Only those the
// server lets be shared get here (lib/studio/share.ts).
import { useState } from "react";
import { View } from "react-native";

import { ApiError } from "../../lib/api/errors";
import { api, calls } from "../../lib/api/instance";
import { copyText, shareLink } from "../../lib/files/open";
import { WORDS } from "../../lib/studio/labels";
import { DEFAULT_EXPIRY, EXPIRY_CHOICES, type ExpiryChoice, expiryPayload, shareFailureWords } from "../../lib/studio/share";
import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { Segmented } from "../../ui/Segmented";
import type { SheetContentProps } from "../../ui/sheets/SheetHost";
import { SheetHeader } from "../../ui/sheets/Sheet";
import { Text } from "../../ui/Text";
import { makeStyles, useTheme } from "../../ui/theme/ThemeProvider";
import { radius, space } from "../../ui/theme/tokens";
import { useDelayedFlag } from "../../ui/useDelayedFlag";
import { useStudioOutput, useStudioScope } from "./queries";

type Made = { url: string; expiresAt: string | null };

export function ShareOutputSheet({ props, close }: SheetContentProps<{ notebookId: number; outputId: number }>) {
  const { notebookId, outputId } = props;
  const st = useStyles();
  const { colors } = useTheme();
  const { scope } = useStudioScope(notebookId);
  const { output } = useStudioOutput(notebookId, outputId);
  const [expiry, setExpiry] = useState<ExpiryChoice>(DEFAULT_EXPIRY);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [made, setMade] = useState<Made | null>(null);
  const [copied, setCopied] = useState(false);
  const showSpinner = useDelayedFlag(creating);

  const create = async () => {
    if (!scope || creating) return;
    setCreating(true);
    setError(null);
    try {
      const link = await calls.shareOutput(notebookId, outputId, expiryPayload(expiry).expires_in_days);
      setMade({ url: api.url(link.public_url), expiresAt: link.expires_at ?? null });
    } catch (e) {
      setError(shareFailureWords(e instanceof ApiError ? e.status : undefined, { not_ready: WORDS.share_output_not_ready, not_allowed: WORDS.share_not_allowed, failed: WORDS.share_create_failed }));
    } finally {
      setCreating(false);
    }
  };

  const expiresLabel = made?.expiresAt ? WORDS.share_expires_on(new Date(made.expiresAt).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" })) : WORDS.share_never_expires;

  return (
    <View>
      <SheetHeader title={WORDS.share_title_output} onClose={() => close()} testID="share-output" />
      <View style={st.body}>
        <Text tone="muted">{WORDS.share_description(output?.title ?? "")}</Text>
        {made ? (
          <>
            <Text selectable style={[st.link, { borderColor: colors.border }]} testID="share-output-url" accessibilityLabel={`${WORDS.share_link_label}: ${made.url}`}>
              {made.url}
            </Text>
            <Text variant="small" tone="muted" testID="share-output-expiry">
              {WORDS.share_read_only} · {expiresLabel}
            </Text>
            <View style={st.actions}>
              <Button
                kind="outline"
                icon={copied ? "check" : "copy"}
                label={copied ? WORDS.share_copied : WORDS.share_copy}
                onPress={() => void copyText(made.url).then((ok) => (ok ? setCopied(true) : setError(WORDS.share_copy_failed)))}
                testID="share-output-copy"
                style={{ flex: 1 }}
              />
              <Button kind="primary" icon="share" label="Share…" onPress={() => close(() => void shareLink(made.url, output?.title).catch(() => {}))} testID="share-output-share" style={{ flex: 1 }} />
            </View>
            <Text variant="caption" tone="muted">
              {WORDS.share_manage_links}: More → Settings → Public links.
            </Text>
            <Button kind="ghost" label={WORDS.share_done} onPress={() => close()} testID="share-output-done" />
          </>
        ) : (
          <>
            <View style={[st.warning, { borderColor: colors.warningText }]} accessibilityRole="text">
              <Icon name="warning" size={18} color={colors.warningText} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="label" tone="warning">
                  {WORDS.share_warning_title}
                </Text>
                <Text variant="small" tone="warning">
                  {WORDS.share_warning_body}
                </Text>
              </View>
            </View>
            <Text variant="label">{WORDS.share_expiry_label}</Text>
            <Segmented value={expiry} onChange={setExpiry} label={WORDS.share_expiry_label} testID="share-output-expiry-choice" options={EXPIRY_CHOICES.map((c) => ({ value: c, label: WORDS.share_expiry[c], testID: `share-output-expiry-${c}` }))} />
            <Text variant="caption" tone="muted">
              {WORDS.share_snapshot_note}
            </Text>
            {error ? (
              <Text tone="danger" variant="small" accessibilityLiveRegion="assertive" testID="share-output-error">
                {error}
              </Text>
            ) : null}
            <View style={st.actions}>
              <Button kind="ghost" label={WORDS.share_cancel} onPress={() => close()} testID="share-output-cancel" style={{ flex: 1 }} />
              <Button kind="primary" label={WORDS.share_create} onPress={() => void create()} busy={showSpinner} disabled={creating || !output || output.status !== "ready"} testID="share-output-create" style={{ flex: 1 }} />
            </View>
          </>
        )}
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  body: { padding: space[4], gap: space[3] },
  warning: { flexDirection: "row", gap: space[3], borderWidth: 1, borderRadius: radius.md, padding: space[3], backgroundColor: c.panel },
  link: { borderWidth: 1, borderRadius: radius.sm, padding: space[3], fontFamily: "Menlo", fontSize: 12, color: c.fg },
  actions: { flexDirection: "row", gap: space[2] },
}));
