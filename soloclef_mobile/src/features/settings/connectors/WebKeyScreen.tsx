// Exa, Tavily or Browserbase (the website's Manage dialog for its Web
// cards): which key the account uses, picked between this server's (offered
// only when it has one) and the person's own; and the person's own key,
// added, replaced or removed. A key is checked with the provider before it
// is saved, and adding one chooses it. The server's key is never shown.
import * as WebBrowser from "expo-web-browser";
import { useState } from "react";
import { View } from "react-native";

import { Button } from "../../../ui/Button";
import { Card, CardActions } from "../../../ui/Card";
import { ChoiceCards } from "../../../ui/ChoiceCards";
import { Section } from "../../../ui/Section";
import { sheets } from "../../../ui/sheets/sheetQueue";
import { Text } from "../../../ui/Text";
import { TextField } from "../../../ui/TextField";
import { makeStyles } from "../../../ui/theme/ThemeProvider";
import { space } from "../../../ui/theme/tokens";
import { openSheet } from "../../sheets/catalog";
import { settingsApi, type WebKeyChoice } from "../api";
import { useWebKeys } from "../queries";
import { useAction } from "../useAction";
import { SettingsPage } from "../SettingsPage";
import { pickEffect, WEB_KEY_INFO, webKeyChoice, type WebKeyProvider } from "./webKeys";

export function WebKeyScreen({ provider }: { provider: WebKeyProvider }) {
  const st = useStyles();
  const info = WEB_KEY_INFO[provider];
  const keys = useWebKeys();
  const row = keys.data?.find((r) => r.provider === provider);
  const [replacing, setReplacing] = useState(false);
  const [key, setKey] = useState("");
  const [project, setProject] = useState("");
  const [refused, setRefused] = useState<string | null>(null);

  // The choice shown is the server's answer, unless the person picked
  // something since that answer: a pick is kept only while the answer it was
  // made against stands, so a key added or removed, or a pick stored, shows
  // what the server now says.
  const uses = row?.uses ?? null;
  const serverKey = row?.server_key ?? false;
  const hasOwn = !!row?.own_key;
  const answer = `${uses}|${serverKey}|${hasOwn}`;
  const [local, setLocal] = useState<{ answer: string; value: WebKeyChoice } | null>(null);
  const picked: WebKeyChoice = local && local.answer === answer ? local.value : row ? webKeyChoice(row) : "own";
  const setPicked = (value: WebKeyChoice) => setLocal({ answer, value });

  const choose = useAction((uses: WebKeyChoice) => settingsApi.chooseWebKey(provider, uses), {
    failed: "Couldn't save the choice. Try again.",
    refresh: [["web-keys"]],
  });
  const save = useAction(
    async () => {
      setRefused(null);
      return settingsApi.addWebKey(provider, key.trim(), info.needsProject ? project.trim() : undefined);
    },
    {
      done: `${info.title} key saved`,
      failed: "Couldn't save the key. Try again.",
      refresh: [["web-keys"]],
      after: () => {
        setKey("");
        setProject("");
        setReplacing(false);
      },
    },
  );
  const remove = useAction(() => settingsApi.removeWebKey(provider), {
    done: `${info.title} key removed`,
    failed: `Couldn't remove the ${info.title} key. Try again.`,
    refresh: [["web-keys"]],
  });

  const pick = (next: WebKeyChoice) => {
    if (!row) return;
    setPicked(next);
    setReplacing(false);
    if (pickEffect(row, next) !== "store") return;
    // A choice the server did not store is undone on the page too.
    void choose.run(next).then((stored) => {
      if (!stored) setLocal(null);
    });
  };
  const submit = async () => {
    if (!key.trim()) return setRefused("Enter the API key");
    if (info.needsProject && !project.trim()) return setRefused("Enter the project ID");
    // The provider's refusal is said under the field (save.error) as well as in the toast.
    await save.run();
  };

  const showOwn = !serverKey || picked === "own";
  const showForm = !hasOwn || replacing;
  const shownError = refused ?? save.error;

  return (
    <SettingsPage
      title={info.title}
      testID={`screen-connector-${provider}`}
      error={keys.error}
      onRetry={() => void keys.refetch()}
      loading={keys.isPending && !keys.data}
      onRefresh={() => keys.refetch()}
      keyboard
      fallback="Couldn't load the keys."
    >
      {row && serverKey ? (
        <ChoiceCards
          label="Key used"
          value={picked}
          onChange={pick}
          testID="web-key-uses"
          options={[
            { value: "server", label: "This server's key", testID: "web-key-uses-server" },
            { value: "own", label: "My own key", testID: "web-key-uses-own" },
          ]}
        />
      ) : null}
      {row && showOwn ? (
        <Section title="Your key">
          {showForm ? (
            <View style={st.form}>
              <TextField
                label={`${info.title} API key`}
                placeholder="Paste your API key"
                value={key}
                onChangeText={(text) => {
                  setKey(text);
                  setRefused(null);
                }}
                secureTextEntry
                autoCapitalize="none"
                autoCorrect={false}
                editable={!save.busy}
                testID="web-key-field"
              />
              {info.needsProject ? (
                <TextField
                  label="Browserbase project ID"
                  placeholder="Paste your project ID"
                  value={project}
                  onChangeText={(text) => {
                    setProject(text);
                    setRefused(null);
                  }}
                  autoCapitalize="none"
                  autoCorrect={false}
                  editable={!save.busy}
                  testID="web-key-project"
                />
              ) : null}
              {save.busy ? (
                <Text variant="caption" tone="muted" testID="web-key-checking">
                  {`Checking the key with ${info.title}…`}
                </Text>
              ) : shownError ? (
                <Text variant="caption" tone="danger" accessibilityRole="alert" testID="web-key-error">
                  {shownError}
                </Text>
              ) : null}
              <View style={st.actions}>
                <Button small kind="primary" label="Save" busy={save.busy} onPress={() => void submit()} testID="web-key-save" />
                {replacing ? <Button small kind="ghost" label="Cancel" disabled={save.busy} onPress={() => setReplacing(false)} testID="web-key-cancel" /> : null}
                <Button small kind="ghost" icon="external" label={`Get a key from ${info.title}`} onPress={() => sheets.whenClear(() => void WebBrowser.openBrowserAsync(info.keyPage).catch(() => {}))} testID="web-key-get" />
              </View>
            </View>
          ) : (
            <Card testID="web-key-own">
              <View style={st.line}>
                <Text tone="muted">Key</Text>
                <Text testID="web-key-mask">{row.own_key?.key_mask}</Text>
              </View>
              {row.own_key?.project_id ? (
                <View style={st.line}>
                  <Text tone="muted">Project</Text>
                  <Text numberOfLines={1} style={st.value} testID="web-key-project-id">
                    {row.own_key.project_id}
                  </Text>
                </View>
              ) : null}
              <CardActions>
                {/* A key kept with a choice of the server's, which this server no longer has: used only once the person says. */}
                {!serverKey && uses !== "own" ? <Button small kind="primary" label="Use this key" busy={choose.busy} onPress={() => void choose.run("own")} testID="web-key-use" /> : null}
                <Button small kind="outline" icon="edit" label="Replace key" onPress={() => setReplacing(true)} testID="web-key-replace" />
                <Button
                  small
                  kind="ghost"
                  icon="delete"
                  label="Remove"
                  busy={remove.busy}
                  onPress={() => openSheet("confirm", { title: `Remove your ${info.title} key?`, confirmLabel: "Remove", destructive: true, onConfirm: () => void remove.run(), testID: "web-key-remove" })}
                  testID="web-key-remove"
                />
              </CardActions>
            </Card>
          )}
        </Section>
      ) : null}
    </SettingsPage>
  );
}

const useStyles = makeStyles(() => ({
  form: { gap: space[2] },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  line: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: space[3] },
  value: { flexShrink: 1 },
}));
