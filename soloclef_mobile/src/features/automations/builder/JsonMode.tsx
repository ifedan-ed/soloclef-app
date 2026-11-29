// Edit as JSON (plan §2.6: "checked by zod, with errors shown inline"): the
// same payload the form makes, in a monospace box; Format tidies it; the
// contract schema's issues (schemas.ts) list under it, one line each, as on
// the web's json-mode-panel.tsx. A notice says when the form can't show
// what the JSON holds.
import { View } from "react-native";

import { Button } from "../../../ui/Button";
import { Field } from "../../../ui/Field";
import { Notice } from "../../../ui/Notice";
import { Text } from "../../../ui/Text";
import { makeStyles } from "../../../ui/theme/ThemeProvider";

export function JsonMode({ text, issues, notice, onChange, onFormat }: { text: string; issues: string[]; notice?: string; onChange: (text: string) => void; onFormat: () => void }) {
  const st = useStyles();
  return (
    <>
      {notice ? (
        <Notice kind="warning" testID="builder-json-notice">
          {notice}
        </Notice>
      ) : null}
      <Field label="Automation as JSON" mono multiline autoCapitalize="none" autoCorrect={false} spellCheck={false} value={text} onChangeText={onChange} style={st.editor} testID="builder-json" />
      <Button small kind="secondary" icon="json" label="Format" onPress={onFormat} style={st.self} testID="builder-json-format" />
      {issues.length ? (
        <Notice kind="error" title={issues.length === 1 ? "1 issue" : `${issues.length} issues`} testID="builder-json-issues">
          <View>
            {issues.map((issue) => (
              <Text key={issue} variant="caption" tone="danger" style={st.mono}>
                • {issue}
              </Text>
            ))}
          </View>
        </Notice>
      ) : null}
    </>
  );
}

const useStyles = makeStyles(() => ({
  editor: { minHeight: 320 },
  self: { alignSelf: "flex-start" },
  mono: { fontFamily: "monospace" },
}));
