// The research box's two menus as sheets (the web's research-source-menu.tsx
// and research-mode-menu.tsx). Where to look: one tap picks one source (or
// Read a web page) and closes the sheet; "Search several at once" turns the
// list into checkboxes for up to 4, with Done. The sheet reads which sources
// this server can search itself, again each time it opens (a key added in
// Settings shows at once); until that answer is in, a source that needs a
// key says "Checking…" and can't be picked. Sources that can't be searched
// are greyed with why. How hard: Fast or Deep, one tap each.
import { useState } from "react";
import { ScrollView, View } from "react-native";

import { Checkbox } from "../../../ui/Checkbox";
import { Icon } from "../../../ui/Icon";
import { ListRow } from "../../../ui/ListRow";
import { Button } from "../../../ui/Button";
import { SheetHeader } from "../../../ui/sheets/Sheet";
import type { SheetContentProps } from "../../../ui/sheets/SheetHost";
import { Text } from "../../../ui/Text";
import { makeStyles, useTheme } from "../../../ui/theme/ThemeProvider";
import { gutter, space } from "../../../ui/theme/tokens";
import { canTick, MAX_RESEARCH_SOURCES, pickOnly, type ResearchMode, RESEARCH_MODES, setSeveral, type SourcePicks, toggleSource } from "./researchPicks";
import { READ_PAGE_ID, type ResearchBoxSource, type ResearchSourceId, SOURCE_GROUPS, sourceAvailability, sourceIcon, SOURCE_NAMES } from "./researchSources";
import type { Scope } from "../sourceQueries";
import { useResearchStatus } from "./useResearch";

export type ResearchSourcesProps = { scope: Scope | null; picks: SourcePicks; onChange: (picks: SourcePicks) => void };

export function ResearchSourcesSheet({ props, close }: SheetContentProps<ResearchSourcesProps>) {
  const status = useResearchStatus(props.scope, { fresh: true });
  const { unavailable, pageReader } = status;
  // A sheet's props are what it opened with: the picks it changes live here, and each change is also handed back.
  const [picks, setPicks] = useState(props.picks);
  const onChange = (next: SourcePicks) => {
    setPicks(next);
    props.onChange(next);
  };
  const st = useStyles();
  const { colors } = useTheme();
  const anyUnavailable = Object.keys(unavailable).length > 0;
  const reasonFor = (id: ResearchBoxSource) => (id === READ_PAGE_ID ? null : sourceAvailability(id as ResearchSourceId, status));
  const detailFor = (id: ResearchBoxSource) => {
    const reason = reasonFor(id);
    // A reason this build does not know still means the source can't be searched: said plainly.
    if (reason) return reason === "checking" ? "Checking…" : reason === "not_connected" ? "Not connected" : reason === "not_available" ? "Not searched by this server" : "Not available";
    if (id === READ_PAGE_ID) return pageReader === "browserbase" ? "One link, read with Browserbase" : "One link, read in the background";
    return undefined;
  };
  return (
    <View style={st.fill}>
      <SheetHeader title="Where to look" onClose={() => close()} testID="research-sources" />
      <ScrollView>
        <Checkbox checked={picks.several} onChange={(on) => onChange(setSeveral(picks, on))} label="Search several at once" detail={picks.several ? `Tick up to ${MAX_RESEARCH_SOURCES} sources. They're searched side by side.` : "One source at a time"} testID="research-several" />
        {SOURCE_GROUPS.map((group) => (
          <View key={group.key}>
            <Text variant="caption" tone="muted" style={st.group} accessibilityRole="header">
              {group.title.toUpperCase()}
            </Text>
            {group.ids.map((id) => {
              const reason = reasonFor(id);
              const name = SOURCE_NAMES[id];
              if (picks.several && id !== READ_PAGE_ID) {
                const sid = id as ResearchSourceId;
                return (
                  <View key={id} style={st.checkRow}>
                    <Icon name={sourceIcon(id)} size={18} color={colors.mutedFg} />
                    <Checkbox checked={picks.sources.includes(sid)} disabled={!!reason || !canTick(picks, sid)} onChange={() => onChange(toggleSource(picks, sid))} label={name} detail={detailFor(id) ?? (canTick(picks, sid) ? undefined : `Up to ${MAX_RESEARCH_SOURCES} at once`)} testID={`research-source-${id}`} style={st.check} />
                  </View>
                );
              }
              const on = !picks.several && picks.source === id;
              return (
                <View key={id} style={reason ? st.off : undefined}>
                  <ListRow
                    icon={sourceIcon(id)}
                    label={name}
                    detail={detailFor(id)}
                    chevron={false}
                    testID={`research-source-${id}`}
                    onPress={() => {
                      if (reason) return;
                      close(() => onChange(pickOnly(picks, id)));
                    }}
                  />
                  {on ? (
                    <View style={st.tick} pointerEvents="none">
                      <Icon name="check" size={18} color={colors.fg} />
                    </View>
                  ) : null}
                </View>
              );
            })}
          </View>
        ))}
        {anyUnavailable ? (
          <Text variant="caption" tone="muted" style={st.hint}>
            Exa and Tavily need a key: Settings, Connectors.
          </Text>
        ) : null}
        {picks.several ? <Button label="Done" onPress={() => close()} style={st.done} testID="research-sources-done" /> : null}
      </ScrollView>
    </View>
  );
}

export type ResearchModeProps = { mode: ResearchMode; onChange: (mode: ResearchMode) => void };

const MODE_WORDS: Record<ResearchMode, { label: string; detail: string }> = {
  fast: { label: "Fast research", detail: "A quick search for a handful of good sources." },
  deep: { label: "Deep research", detail: "Reads more widely and ranks the best sources. Takes longer." },
};

export function ResearchModeSheet({ props, close }: SheetContentProps<ResearchModeProps>) {
  const st = useStyles();
  const { colors } = useTheme();
  return (
    <View>
      <SheetHeader title="Research mode" onClose={() => close()} testID="research-mode" />
      {RESEARCH_MODES.map((mode) => (
        <View key={mode}>
          <ListRow icon={mode} label={MODE_WORDS[mode].label} detail={MODE_WORDS[mode].detail} chevron={false} testID={`research-mode-${mode}`} onPress={() => close(() => props.onChange(mode))} />
          {props.mode === mode ? (
            <View style={st.tick} pointerEvents="none">
              <Icon name="check" size={18} color={colors.fg} />
            </View>
          ) : null}
        </View>
      ))}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1, minHeight: 0 },
  group: { paddingHorizontal: gutter, paddingTop: space[3], paddingBottom: space[1], letterSpacing: 0.5 },
  checkRow: { flexDirection: "row", alignItems: "center", paddingLeft: gutter },
  check: { flex: 1, paddingLeft: space[3] },
  off: { opacity: 0.5 },
  tick: { position: "absolute", right: gutter, top: 0, bottom: 0, justifyContent: "center" },
  hint: { paddingHorizontal: gutter, paddingVertical: space[2] },
  done: { marginHorizontal: gutter, marginVertical: space[3] },
  dividerColor: { color: c.border },
}));
