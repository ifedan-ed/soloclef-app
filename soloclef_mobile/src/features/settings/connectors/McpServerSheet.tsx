// Adding or editing an MCP server, in the shape the API takes
// (soloclef_api/internal/searchconnectors readServerSettings): a name, the
// https address, the transport (streamable HTTP or server-sent events), how
// it is signed in to (none, an API key in a header, or a bearer token; the
// website's form, features/mcp-server-form) and any extra headers as name and
// value rows. A secret the server masked is sent back as it came and kept.
// An OAuth server keeps its sign-in as it is: signing in to one needs the
// website's browser flow, so the phone neither starts one nor offers OAuth for
// a new server. Paste JSON on a second page fills the fields. Test connects
// before anything is saved. The address rule follows the server's policy: a
// person's own server may use any public https address; an administrator's
// must be on the allowed list.
import { useState } from "react";
import { ScrollView, View } from "react-native";

import { errorMessage } from "../../../lib/api/errors";
import { Button } from "../../../ui/Button";
import { Field } from "../../../ui/Field";
import { IconButton } from "../../../ui/IconButton";
import { Notice } from "../../../ui/Notice";
import { Select } from "../../../ui/Select";
import type { SheetContentProps } from "../../../ui/sheets/SheetHost";
import { SheetHeader } from "../../../ui/sheets/Sheet";
import { useSheetPages } from "../../../ui/sheets/SheetPages";
import { Text } from "../../../ui/Text";
import { makeStyles } from "../../../ui/theme/ThemeProvider";
import { space } from "../../../ui/theme/tokens";
import { settingsApi, type McpConnector, type McpTest } from "../api";
import { useMcpConnectionConfig, useMcpPolicy } from "../queries";
import { authForWrite, MCP_EXAMPLE_CONFIG, mcpAddressRule, mcpServerOrigin, mcpUrlError, parseMcpConfig, type McpAuthWrite, type McpServerWrite, type McpTransport } from "../rules";
import { useAction } from "../useAction";
import { headerLines } from "./mcpWords";

// The two the API takes (a plain "http" transport is refused).
const TRANSPORTS = [
  { value: "streamable-http", label: "Streamable HTTP", detail: "The usual choice" },
  { value: "sse", label: "Server-sent events" },
];

type SignIn = "none" | "header" | "bearer";
// The website's choices and their words (features/mcp-server-form/ui/auth-fields.tsx).
const SIGN_INS = [
  { value: "none", label: "None" },
  { value: "header", label: "API key in a header" },
  { value: "bearer", label: "Bearer token" },
];
/** The header most API-key servers use, offered first (the website's DEFAULT_KEY_HEADER). */
const DEFAULT_KEY_HEADER = "X-API-Key";

type Header = { name: string; value: string };

export function McpServerSheet({ props, close }: SheetContentProps<{ server?: McpConnector }>) {
  const st = useStyles();
  const policy = useMcpPolicy();
  const editing = props.server;
  const existing = editing?.server_config;
  const saved = existing ? authForWrite(existing.auth) : null;
  // A saved OAuth server's sign-in goes back exactly as it was: the phone cannot sign in to one.
  const keptOAuth = saved?.type === "oauth" ? saved : null;
  const connection = useMcpConnectionConfig(editing?.id ?? -1);
  const pages = useSheetPages<"form" | "json">("form");
  const [name, setName] = useState(editing?.name ?? "");
  const [url, setUrl] = useState(existing?.url ?? "");
  const [transport, setTransport] = useState<string>(existing?.transport === "sse" ? "sse" : "streamable-http");
  const [signIn, setSignIn] = useState<SignIn>(saved?.type === "header" || saved?.type === "bearer" ? saved.type : "none");
  const [headerName, setHeaderName] = useState(saved?.type === "header" ? saved.header_name : DEFAULT_KEY_HEADER);
  const [headerValue, setHeaderValue] = useState(saved?.type === "header" ? saved.value : "");
  const [token, setToken] = useState(saved?.type === "bearer" ? saved.token : "");
  const [headers, setHeaders] = useState<Header[]>(headerLines(existing?.headers));
  const [json, setJson] = useState("");
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [test, setTest] = useState<McpTest | null>(null);
  const [testError, setTestError] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const urlError = url ? mcpUrlError(url) : null;
  const auth: McpAuthWrite = keptOAuth ?? (signIn === "header" ? { type: "header", header_name: headerName.trim(), value: headerValue } : signIn === "bearer" ? { type: "bearer", token: token.trim() } : { type: "none" });
  // What the API would refuse, said here: a key header needs its name and key, a bearer sign-in its token.
  const authMissing = auth.type === "header" ? !auth.header_name || !auth.value : auth.type === "bearer" ? !auth.token : false;
  const config: McpServerWrite = {
    url: url.trim(),
    transport: transport as McpTransport,
    auth,
    headers: Object.fromEntries(headers.filter((h) => h.name.trim()).map((h) => [h.name.trim(), h.value])),
  };
  const ready = !!name.trim() && !!url.trim() && !urlError && !authMissing;
  // The rule this server is saved under: its own origin when editing (once the connectors list says it), else this person's.
  const allowListApplies = editing ? connection !== undefined && mcpServerOrigin(connection) === "site" : !!policy.data?.allow_list_applies;

  const applyJson = () => {
    const parsed = parseMcpConfig(json);
    if (!parsed.config) {
      setJsonError(parsed.error);
      return;
    }
    if (parsed.config.auth.type === "oauth" && !keptOAuth) {
      setJsonError("OAuth servers are added on the website, where you sign in to them.");
      return;
    }
    setJsonError(null);
    setUrl(parsed.config.url);
    setTransport(parsed.config.transport);
    const pasted = parsed.config.auth;
    if (pasted.type === "header") {
      setSignIn("header");
      setHeaderName(pasted.header_name);
      setHeaderValue(pasted.value);
    } else if (pasted.type === "bearer") {
      setSignIn("bearer");
      setToken(pasted.token);
    } else if (pasted.type === "none") {
      setSignIn("none");
    }
    setHeaders(headerLines(parsed.config.headers));
    if (parsed.name && !name.trim()) setName(parsed.name);
    pages.back();
  };
  const runTest = async () => {
    setTesting(true);
    setTest(null);
    setTestError(null);
    try {
      setTest(await settingsApi.testMcp(editing ? { ...config, connector_id: editing.id } : config));
    } catch (e) {
      setTestError(errorMessage(e, "Failed to connect"));
    } finally {
      setTesting(false);
    }
  };
  const save = useAction(() => (editing ? settingsApi.updateMcp(editing.id, { name: name.trim(), server_config: config }) : settingsApi.createMcp({ name: name.trim(), server_config: config })), {
    done: editing ? "MCP server updated" : "MCP server added",
    failed: editing ? "Couldn't save this server" : "Couldn't add this server",
    refresh: [["mcp-servers"], ["connectors"]],
  });

  if (pages.page === "json") {
    return (
      <View style={st.sheet}>
        <SheetHeader title="Paste JSON" onBack={pages.back} onClose={() => close()} testID="mcp-json" />
        <ScrollView style={st.scroll} contentContainerStyle={st.body} keyboardShouldPersistTaps="handled">
          <Text variant="small" tone="muted">
            One remote server configuration: name, url (https, {mcpAddressRule(allowListApplies)}), transport (optional), auth or an Authorization: Bearer header (optional), other headers (optional).
          </Text>
          <Field label="Configuration (JSON)" value={json} onChangeText={(v) => { setJson(v); setJsonError(null); }} multiline mono autoCapitalize="none" autoCorrect={false} placeholder={MCP_EXAMPLE_CONFIG} error={jsonError} style={st.json} testID="mcp-json-text" />
          <View style={st.row}>
            <Button small kind="ghost" label="Example" onPress={() => setJson(MCP_EXAMPLE_CONFIG)} testID="mcp-json-example" />
            <Button small label="Use this" disabled={!json.trim()} onPress={applyJson} testID="mcp-json-apply" />
          </View>
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={st.sheet}>
      <SheetHeader title={editing ? "Edit MCP server" : "Add an MCP server"} onClose={() => close()} testID="mcp-server-sheet" />
      <ScrollView style={st.scroll} contentContainerStyle={st.body} keyboardShouldPersistTaps="handled">
        <Field label="Name" placeholder="e.g. Exa web search" value={name} onChangeText={setName} testID="mcp-name" />
        <Field label="Server URL" placeholder="https://mcp.example.com/mcp" value={url} onChangeText={setUrl} autoCapitalize="none" autoCorrect={false} keyboardType="url" textContentType="URL" error={urlError} hint={`https, ${mcpAddressRule(allowListApplies)}. Local (stdio) servers are not supported.`} testID="mcp-url" />
        <Select label="Transport" options={TRANSPORTS} value={transport} onChange={setTransport} testID="mcp-transport" />
        {keptOAuth ? (
          <Notice kind="info" testID="mcp-oauth-kept">
            This server signs in with OAuth. Its sign-in is kept as it is; to sign in again, use the website.
          </Notice>
        ) : (
          <>
            <Select label="Sign-in" options={SIGN_INS} value={signIn} onChange={(v) => setSignIn(v as SignIn)} testID="mcp-auth" />
            {signIn === "header" ? (
              <>
                <Field label="Header name" placeholder={DEFAULT_KEY_HEADER} value={headerName} onChangeText={setHeaderName} autoCapitalize="none" autoCorrect={false} testID="mcp-auth-header-name" />
                <Field label="API key" value={headerValue} onChangeText={setHeaderValue} autoCapitalize="none" autoCorrect={false} hint="Shown as •••• once saved, and kept unless you replace it." testID="mcp-auth-header-value" />
              </>
            ) : null}
            {signIn === "bearer" ? (
              <Field label="Token" value={token} onChangeText={setToken} autoCapitalize="none" autoCorrect={false} hint="Sent as Authorization: Bearer …. Shown as •••• once saved, and kept unless you replace it." testID="mcp-auth-token" />
            ) : null}
          </>
        )}
        <Text variant="label">Other headers</Text>
        <Text variant="caption" tone="muted">
          Only what the server asks for besides its sign-in. Values show as •••• and are kept unless you replace them.
        </Text>
        {headers.map((h, i) => (
          <View key={i} style={st.header}>
            <View style={st.grow}>
              <Field label={`Header ${i + 1} name`} placeholder="Authorization" value={h.name} onChangeText={(v) => setHeaders((hs) => hs.map((x, j) => (j === i ? { ...x, name: v } : x)))} autoCapitalize="none" autoCorrect={false} testID={`mcp-header-${i}-name`} />
            </View>
            <View style={st.grow}>
              <Field label={`Header ${i + 1} value`} placeholder="Bearer your_api_key" value={h.value} onChangeText={(v) => setHeaders((hs) => hs.map((x, j) => (j === i ? { ...x, value: v } : x)))} autoCapitalize="none" autoCorrect={false} secureTextEntry={false} testID={`mcp-header-${i}-value`} />
            </View>
            <IconButton icon="close" label={`Remove header ${i + 1}`} onPress={() => setHeaders((hs) => hs.filter((_x, j) => j !== i))} testID={`mcp-header-${i}-remove`} />
          </View>
        ))}
        <View style={st.row}>
          <Button small kind="outline" icon="plus" label="Add header" onPress={() => setHeaders((hs) => [...hs, { name: "", value: "" }])} testID="mcp-header-add" />
          <Button small kind="outline" icon="copy" label="Paste JSON" onPress={() => pages.push("json")} testID="mcp-paste-json" />
        </View>
        {test || testError ? (
          <Notice kind={test?.status === "success" ? "success" : "error"} title={test?.status === "success" ? "Connection successful" : "Connection failed"} testID="mcp-test-result">
            <Text variant="small" tone={test?.status === "success" ? "success" : "danger"}>
              {test?.status === "success" ? `Successfully connected. Found ${test.tools.length} ${test.tools.length === 1 ? "tool" : "tools"}.` : (testError ?? test?.message ?? "Failed to connect")}
            </Text>
          </Notice>
        ) : null}
        <View style={st.row}>
          <Button small kind="secondary" icon="zap" label="Test connection" busy={testing} disabled={!url.trim() || !!urlError || save.busy} onPress={() => void runTest()} testID="mcp-test" />
          <Button small label={editing ? "Save changes" : "Add server"} busy={save.busy} disabled={!ready || testing} onPress={() => void save.run().then((r) => r !== undefined && close())} testID="mcp-save" />
          <Button small kind="ghost" label="Cancel" onPress={() => close()} testID="mcp-cancel" />
        </View>
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles(() => ({
  // A form taller than the sheet scrolls inside it, its last buttons reachable (GenerateSheet's way).
  sheet: { maxHeight: "100%", flexShrink: 1 },
  scroll: { flexGrow: 0, flexShrink: 1 },
  body: { padding: space[4], gap: space[3] },
  row: { flexDirection: "row", gap: space[2], flexWrap: "wrap" },
  header: { flexDirection: "row", gap: space[2], alignItems: "flex-end" },
  grow: { flex: 1, minWidth: 0 },
  json: { minHeight: 180 },
}));
