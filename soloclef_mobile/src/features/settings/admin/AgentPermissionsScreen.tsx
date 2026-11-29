// Admin → Agent permissions (the web's Settings → Agent permissions): every
// tool the assistant can use runs without asking, and a switch makes one
// tool ask first (the owner's rule: "let default be to always allow all,
// then settings you can change it"). The list is the server's, headings and
// order included (soloclef_api/internal/agentrules), so a tool added there
// shows here with nothing to change. A switch saves at once; either way it
// can be flipped back, so nothing is confirmed.
import { useState } from "react";

import { Section } from "../../../ui/Section";
import { SwitchRow } from "../../../ui/SwitchRow";
import { Text } from "../../../ui/Text";
import { settingsApi, type AgentTool } from "../api";
import { useAgentTools } from "../queries";
import { useAction } from "../useAction";
import { SettingsPage } from "../SettingsPage";
import { groupTools, toolKey, toolLabel } from "./askFirst";

export function AgentPermissionsScreen() {
  const tools = useAgentTools();
  return (
    <SettingsPage
      title="Agent permissions"
      testID="screen-admin-agent-permissions"
      error={tools.error}
      onRetry={() => void tools.refetch()}
      loading={tools.isPending && !tools.data}
      onRefresh={() => tools.refetch()}
      fallback="Couldn't load the tools."
    >
      <Text variant="small" tone="muted">
        The assistant uses every tool without asking. Switch on Ask first for a tool you want to approve each time: the chat then shows what it is about to do and waits for you. Choosing Always allow on that card switches it off again.
      </Text>
      <Text variant="small" tone="muted">
        An email is never sent from the chat without you: a draft waits for you to press Send, whatever is set here.
      </Text>
      {groupTools(tools.data ?? []).map((group) => (
        <Section key={group.key} title={group.heading} testID={`ask-first-group-${group.key}`}>
          {group.tools.map((tool) => (
            <AskFirstRow key={toolKey(tool)} tool={tool} />
          ))}
        </Section>
      ))}
    </SettingsPage>
  );
}

function AskFirstRow({ tool }: { tool: AgentTool }) {
  const label = toolLabel(tool.tool);
  // The switch shows the choice at once. It holds only while the list still
  // says what it said when the switch was flipped: once the refreshed list
  // carries a value, that value is shown. A refusal puts the stored one back.
  const [pending, setPending] = useState<{ to: boolean; from: boolean } | null>(null);
  const value = pending && pending.from === tool.ask_first ? pending.to : tool.ask_first;
  const save = useAction(
    async (askFirst: boolean) => {
      await settingsApi.setAskFirst({ tool: tool.tool, connector_id: tool.connector_id, ask_first: askFirst });
      return true;
    },
    { failed: `Couldn't change ${label.toLowerCase()}.`, refresh: [["agent-permission-tools"], ["agent-tools"]] },
  );
  return (
    <SwitchRow
      label={label}
      detail={tool.tool}
      value={value}
      onChange={(next) => {
        setPending({ to: next, from: tool.ask_first });
        void save.run(next).then((saved) => {
          if (!saved) setPending(null);
        });
      }}
      accessibilityLabel={`Ask first before ${label.toLowerCase()}`}
      testID={`ask-first-${toolKey(tool)}`}
    />
  );
}
