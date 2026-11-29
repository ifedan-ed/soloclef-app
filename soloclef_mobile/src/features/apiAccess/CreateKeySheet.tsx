// Create API key (the web's ApiKeyContent dialogs): a name, an optional
// expiry and what the key may do (all access, or read only / read and write
// with chosen tool groups: keyScopes.ts) on the first page; the new key on
// the second, shown once with Copy,
// screen capture blocked while it shows (plan §9). Closing the sheet is the
// only way past it, so nobody loses a key to an accidental tap.
import { useState } from "react";
import { ScrollView, View } from "react-native";

import { errorMessage } from "../../lib/api/errors";
import { Button } from "../../ui/Button";
import { Checkbox } from "../../ui/Checkbox";
import { CopyField } from "../../ui/CopyField";
import { Field } from "../../ui/Field";
import { Segmented } from "../../ui/Segmented";
import type { SheetContentProps } from "../../ui/sheets/SheetHost";
import { SheetHeader } from "../../ui/sheets/Sheet";
import { useSheetPages } from "../../ui/sheets/SheetPages";
import { Text } from "../../ui/Text";
import { useToast } from "../../ui/Toast";
import { makeStyles } from "../../ui/theme/ThemeProvider";
import { space } from "../../ui/theme/tokens";
import { useNoScreenCapture } from "../../ui/useNoScreenCapture";
import { useMe } from "../settings/account";
import { accessOptions, groupsFor, scopeIsComplete, scopeSummary, scopeToSend, type KeyAccess, type KeyTool } from "./keyScopes";
import { usePatMutations, type CreatedPat } from "./patQueries";

/** A key's name is at most 120 characters (PATCreate's maxLength). docs/limits.md, "Account". */
export const KEY_LABEL_MAX = 120;

export function CreateKeySheet({ close }: SheetContentProps) {
  const st = useStyles();
  const toast = useToast();
  const me = useMe();
  const { create } = usePatMutations(me.data?.id);
  const pages = useSheetPages<"form" | "created">("form");
  const [label, setLabel] = useState("");
  const [days, setDays] = useState("");
  // Read only is where the website starts too: the narrowest key that does
  // something, so a wider one is a choice, never the default.
  const [access, setAccess] = useState<KeyAccess>("read");
  // Kept across level changes (scopeToSend drops what a level does not offer),
  // so going to read only and back does not lose the ticks.
  const [chosen, setChosen] = useState<ReadonlySet<KeyTool>>(new Set());
  const [created, setCreated] = useState<CreatedPat | null>(null);
  useNoScreenCapture(pages.page === "created", "new-api-key");

  const daysNumber = days.trim() ? Number(days.trim()) : null;
  const daysBad = daysNumber !== null && (!Number.isInteger(daysNumber) || daysNumber <= 0);
  const groups = groupsFor(access);
  const toggle = (tool: KeyTool, on: boolean) => {
    const next = new Set(chosen);
    if (on) next.add(tool);
    else next.delete(tool);
    setChosen(next);
  };

  const make = async () => {
    try {
      const key = await create.mutateAsync({ label: label.trim(), expires_in_days: daysNumber, ...scopeToSend(access, chosen) });
      setCreated(key);
      pages.push("created");
    } catch (e) {
      toast(errorMessage(e, "Couldn't create the API key. Try again."), { error: true });
    }
  };

  if (pages.page === "created" && created) {
    return (
      <View>
        <SheetHeader title="Copy your API key now" onClose={() => close()} testID="key-created" />
        <View style={st.body}>
          <Text>This API key is shown only once. Store it somewhere secure before closing this sheet.</Text>
          <CopyField label="API key" value={created.token} testID="key-created-token" />
          <Text variant="small" testID="key-created-scope">
            {scopeSummary(created.access, created.tools)}
          </Text>
          <Text variant="caption" tone="muted">
            {created.label}
            {created.expires_at ? ` · expires ${new Date(created.expires_at).toLocaleDateString()}` : " · never expires"}. Screenshots are blocked while it shows.
          </Text>
          <Button label="Done" onPress={() => close()} testID="key-created-done" />
        </View>
      </View>
    );
  }
  return (
    <View>
      <SheetHeader title="Create API key" onClose={() => close()} testID="key-create" />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={st.body}>
        <Text variant="small" tone="muted">
          Name this API key so you can recognize where it is used later.
        </Text>
        <Field label="Name" value={label} onChangeText={setLabel} maxLength={KEY_LABEL_MAX} placeholder="Browser extension" autoCapitalize="sentences" testID="key-label" />
        <Field label="Expires in days (optional)" value={days} onChangeText={setDays} keyboardType="number-pad" placeholder="Never expires" hint={daysBad ? "A whole number of days, 1 or more" : undefined} testID="key-days" />
        <Text variant="label">Access</Text>
        <Segmented<KeyAccess> value={access} onChange={setAccess} label="Access" testID="key-access" options={accessOptions.map((o) => ({ value: o.value, label: o.label, testID: `key-access-${o.value}` }))} />
        {groups.length > 0 ? (
          <View accessibilityRole="list" accessibilityLabel="Tools" testID="key-tool-groups">
            <Text variant="label">Tools</Text>
            {groups.map((group) => (
              <Checkbox key={group.tool} checked={chosen.has(group.tool)} onChange={(on) => toggle(group.tool, on)} label={group.label} showLabel style={st.tool} testID={`key-tool-${group.tool}`} />
            ))}
          </View>
        ) : null}
        <Button label="Create API key" busy={create.isPending} disabled={!label.trim() || daysBad || !scopeIsComplete(access, chosen)} onPress={() => void make()} testID="key-create-submit" />
        <Button label="Cancel" kind="ghost" disabled={create.isPending} onPress={() => close()} testID="key-create-cancel" />
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles(() => ({
  body: { padding: space[4], gap: space[3] },
  // The sheet's body has its own padding; the box lines up with the fields' right edge.
  tool: { paddingHorizontal: 0 },
}));
