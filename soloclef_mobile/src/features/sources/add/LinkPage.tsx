// Paste a link (the web's "Read a web page" in the research box): one http
// or https address added as a source and read in the background (Browserbase
// when the account has it, else the crawler). A YouTube link is read the
// same way. Search the web for new sources opens the Research page.
import { useState } from "react";
import { View } from "react-native";

import { errorMessage } from "../../../lib/api/errors";
import { Button } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { ListRow } from "../../../ui/ListRow";
import { Text } from "../../../ui/Text";
import { InputBox } from "../../../ui/InputBox";
import { makeStyles, useTheme } from "../../../ui/theme/ThemeProvider";
import { gutter, radius, space } from "../../../ui/theme/tokens";
import { isPageUrl } from "../research/researchSources";
import { useReadWebPage, useResearchStatus } from "../research/useResearch";
import type { Scope } from "../sourceQueries";

export function LinkPage({ scope, onAdded, onResearch }: { scope: Scope; onAdded: () => void; onResearch: () => void }) {
  const st = useStyles();
  const { colors } = useTheme();
  const [url, setUrl] = useState("");
  const [state, setState] = useState<{ status: "idle" } | { status: "failed"; message: string }>({ status: "idle" });
  const reader = useReadWebPage(scope);
  const { pageReader } = useResearchStatus(scope);
  const canAdd = isPageUrl(url) && !reader.isPending;
  const add = () => {
    if (!canAdd) return;
    setState({ status: "idle" });
    reader.mutate(url, {
      onSuccess: onAdded,
      onError: (error) => setState({ status: "failed", message: errorMessage(error, "Couldn't add that page.") }),
    });
  };
  return (
    <View style={st.body}>
      <InputBox label="Paste a link to a web page" icon="link" placeholder="https://" value={url} onChangeText={setUrl} onClear={() => setUrl("")} autoCapitalize="none" autoCorrect={false} keyboardType="url" inputMode="url" returnKeyType="go" onSubmitEditing={add} maxLength={2048} testID="link-url" />
      <Text variant="caption" tone="muted">
        {pageReader === "browserbase" ? "Browserbase opens it in a real browser, so pages built with JavaScript work too." : "It's read the same way as search results you add."}
      </Text>
      {state.status === "failed" ? (
        <View style={st.failed} accessibilityRole="alert" testID="link-failed">
          <Icon name="warning" size={16} color={colors.dangerText} />
          <Text variant="small" tone="danger" style={st.failedText}>
            Couldn’t add that page. {state.message}
          </Text>
        </View>
      ) : null}
      <Button label="Add page" icon="plus" onPress={add} disabled={!canAdd} busy={reader.isPending} testID="link-add" />
      <View style={st.divider} />
      <ListRow icon="search" label="Search the web for new sources" detail="Web, platforms and academic databases; Fast or Deep" onPress={onResearch} testID="link-research" />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  body: { padding: gutter, gap: space[3] },
  failed: { flexDirection: "row", alignItems: "flex-start", gap: space[2], padding: space[3], borderRadius: radius.md, borderWidth: 1, borderColor: c.destructive },
  failedText: { flex: 1 },
  divider: { height: 1, backgroundColor: c.border, marginVertical: space[1] },
}));
