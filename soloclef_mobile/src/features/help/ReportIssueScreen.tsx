// More → Report an issue (plan §2.9): a mail to the site's owner with what
// the person writes and what the app knows (report.ts: version, update,
// phone, language, how live data reaches it, the last error's id, never its
// message). It opens the
// phone's mail composer, or a mailto: link where there is none; nothing is
// sent unless the person sends it. The address is only ever the one the
// chosen server publishes (GET /api/v1/support-contact, set by its
// administrator): the app carries none of its own, since one built in would
// belong to no one on another server (the brand's old one bounced). While it
// is asked, and when the server publishes none or can't be asked, the screen
// says so; the email can still be written, to whoever the person knows runs
// the server, or the report copied. Offline the read waits for the connection
// (the app's queries are offlineFirst: paused, not failed), and the screen
// says at once that the server can't be asked, with Write the email usable:
// a report is most often written when something is wrong.
import Constants from "expo-constants";
import * as Clipboard from "expo-clipboard";
import * as Device from "expo-device";
import * as MailComposer from "expo-mail-composer";
import * as Updates from "expo-updates";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Linking, Platform } from "react-native";

import { backend } from "../../lib/api/instance";
import { serverHost, useServerUrl } from "../../lib/api/server";
import { currentLocale } from "../../lib/i18n/locale";
import { lastError } from "../../lib/errors/lastError";
import { useLiveConnection } from "../../lib/live/current";
import { useOnline } from "../../lib/net/net";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { Field } from "../../ui/Field";
import { Header } from "../../ui/Header";
import { KeyboardScroll } from "../../ui/KeyboardRoom";
import { Screen } from "../../ui/Screen";
import { sheets } from "../../ui/sheets/sheetQueue";
import { Text } from "../../ui/Text";
import { useToast } from "../../ui/Toast";
import { makeStyles } from "../../ui/theme/ThemeProvider";
import { gutter, space } from "../../ui/theme/tokens";
import { useColumn } from "../../ui/layout/useWide";
import { DOCS } from "./docs";
import { parseSupportEmail, reportBody, reportFacts, reportMailto, reportSubject, supportLine, type LiveFact, type ReportFacts, type SupportAddress } from "./report";

/** Where reports go: the chosen server's published address, or why there is none. Never an address of the app's own. */
export function useSupportEmail(): SupportAddress {
  const server = useServerUrl();
  const online = useOnline();
  const q = useQuery({
    queryKey: ["public", "support-contact", server],
    queryFn: async () => parseSupportEmail(await backend.get("/api/v1/support-contact")),
    staleTime: 60_000,
  });
  if (q.data !== undefined) return q.data ? { kind: "known", email: q.data } : { kind: "none" };
  // Offline, or paused (the read goes once the phone is back online): "can't ask it now", not "asking".
  return q.isError || !online || q.fetchStatus === "paused" ? { kind: "unknown" } : { kind: "asking" };
}

function facts(live: LiveFact): ReportFacts {
  return {
    version: Constants.expoConfig?.version ?? "0",
    updateId: Updates.updateId ?? null,
    device: Device.modelName ?? (Platform.OS === "web" ? "Browser" : Platform.OS),
    os: `${Device.osName ?? Platform.OS} ${Device.osVersion ?? ""}`.trim(),
    locale: currentLocale(),
    live,
    lastError: lastError(),
    now: new Date(),
  };
}

export function ReportIssueScreen() {
  const st = useStyles();
  const column = useColumn();
  const toast = useToast();
  const support = useSupportEmail();
  const host = serverHost(useServerUrl());
  const to = support.kind === "known" ? [support.email] : [];
  const [description, setDescription] = useState("");
  const [sent, setSent] = useState(false);
  const subject = reportSubject(DOCS.brand.name);
  // The change stream connected, or polling and why: a phone on a server with the stream reads "Live data: stream (connected)".
  const live = useLiveConnection();
  const lines = reportFacts(facts(live));

  const write = () =>
    sheets.whenClear(async () => {
      const body = reportBody(description, facts(live));
      try {
        if (Platform.OS !== "web" && (await MailComposer.isAvailableAsync())) {
          const result = await MailComposer.composeAsync({ recipients: to, subject, body });
          if (result.status === "sent") setSent(true);
          return;
        }
        const url = reportMailto(to[0] ?? "", subject, body);
        if (await Linking.canOpenURL(url).catch(() => true)) await Linking.openURL(url);
        else toast("No mail app on this phone. Copy the report instead.", { error: true });
      } catch {
        toast("Couldn't open your mail app. Copy the report instead.", { error: true });
      }
    });

  const copy = async () => {
    const ok = await Clipboard.setStringAsync(`${subject}\n\n${reportBody(description, facts(live))}`).catch(() => false);
    toast(ok ? "Report copied" : "Couldn't copy the report", { error: !ok });
  };

  return (
    <Screen edges={["top", "bottom", "left", "right"]} testID="screen-help-report">
      <Header title="Report an issue" />
      <KeyboardScroll contentContainerStyle={[st.body, column]}>
        <Text variant="small" tone="muted">
          Tell {DOCS.brand.name}&apos;s owner what went wrong. The report opens in your own mail app; nothing is sent until you send it.
        </Text>
        <Field label="What happened" value={description} onChangeText={setDescription} multiline maxLines={8} placeholder="What you were doing, what you expected, what you saw" testID="report-description" />
        <Card title="Sent with your report" testID="report-facts">
          {lines.map((line) => (
            <Text key={line} variant="caption" tone="muted" style={st.mono} testID="report-fact">
              {line}
            </Text>
          ))}
          <Text variant="caption" tone="muted" testID="report-to">
            {supportLine(support, host)}
          </Text>
        </Card>
        {/* Off only while the server is being asked (never offline); with no address the mail opens with none, for the person to fill in. */}
        <Button label="Write the email" icon="mail" disabled={support.kind === "asking"} onPress={write} testID="report-write" />
        <Button label="Copy the report" kind="outline" icon="copy" onPress={() => void copy()} testID="report-copy" />
        {sent ? (
          <Text tone="success" accessibilityLiveRegion="polite" testID="report-sent">
            Thanks: your report was sent.
          </Text>
        ) : null}
      </KeyboardScroll>
    </Screen>
  );
}

const useStyles = makeStyles(() => ({
  body: { padding: gutter, gap: space[3], paddingBottom: space[8] },
  mono: { fontFamily: "monospace" },
}));
