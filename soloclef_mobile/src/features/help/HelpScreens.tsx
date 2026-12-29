// More → Help and docs (plan §2.9): the website's docs pages (15 of its 16:
// scripts/sync-web.mjs leaves out the one about the earlier app), drawn
// natively from docs.json (scripts/sync-web.mjs), grouped as the website's
// sidebar groups them; a page draws its Markdown. Links to other docs pages stay in
// the app; everything else opens in the browser sheet, on the chosen
// server's website.
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { ScrollView, View } from "react-native";

import { useServerUrl } from "../../lib/api/server";
import { Button } from "../../ui/Button";
import { Header } from "../../ui/Header";
import { ListRow, ListSection } from "../../ui/ListRow";
import { Markdown } from "../../ui/markdown/Markdown";
import { ReadingScroll } from "../../ui/ReadingScroll";
import { Screen } from "../../ui/Screen";
import { sheets } from "../../ui/sheets/sheetQueue";
import { Text } from "../../ui/Text";
import { makeStyles } from "../../ui/theme/ThemeProvider";
import { gutter, space } from "../../ui/theme/tokens";
import { useColumn } from "../../ui/layout/useWide";
import { docIcon, DOCS, helpLinkTarget, helpSite, onServerSite } from "./docs";

const browse = (url: string) => sheets.whenClear(() => void WebBrowser.openBrowserAsync(url).catch(() => {}));

export function HelpScreen() {
  const st = useStyles();
  const column = useColumn();
  const site = helpSite(useServerUrl());
  return (
    <Screen edges={["top", "bottom", "left", "right"]} testID="screen-help">
      <Header title="Help and docs" />
      <ScrollView contentContainerStyle={[st.list, column]}>
        {DOCS.groups.map((group, i) => (
          <ListSection key={group.title ?? i} title={group.title ?? undefined}>
            {group.pages.map((slug) => {
              const page = DOCS.pages[slug];
              return <ListRow key={slug} icon={docIcon(page.icon)} label={page.title} detail={page.description} onPress={() => router.push({ pathname: "/help/[slug]", params: { slug } })} testID={`help-${slug}`} />;
            })}
          </ListSection>
        ))}
        <ListSection>
          <ListRow icon="globe" label="Open the docs on the website" chevron={false} onPress={() => browse(`${site}/docs`)} testID="help-website" />
        </ListSection>
      </ScrollView>
    </Screen>
  );
}

export function HelpPageScreen({ slug }: { slug: string }) {
  const st = useStyles();
  const column = useColumn();
  const page = DOCS.pages[slug];
  const site = helpSite(useServerUrl());
  if (!page) {
    return (
      <Screen edges={["top", "bottom", "left", "right"]} testID="screen-help-page">
        <Header title="Help" />
        <View style={st.body}>
          <Text tone="muted" testID="help-missing">
            There is no docs page called “{slug}”.
          </Text>
          <Button label="All docs pages" kind="secondary" onPress={() => router.replace("/help")} testID="help-missing-back" />
        </View>
      </Screen>
    );
  }
  const onLink = (url: string) => {
    const target = helpLinkTarget(url, site);
    if ("page" in target) router.push({ pathname: "/help/[slug]", params: { slug: target.page } });
    else if ("browser" in target) browse(target.browser);
  };
  return (
    <Screen edges={["top", "bottom", "left", "right"]} testID="screen-help-page">
      <Header title={page.title} />
      <ReadingScroll contentContainerStyle={[st.body, column]} testID="help-page-scroll">
        {page.description ? (
          <Text tone="muted" testID="help-page-description">
            {page.description}
          </Text>
        ) : null}
        <Markdown text={onServerSite(page.markdown, site)} onLink={onLink} testID="help-page-part-0" />
      </ReadingScroll>
    </Screen>
  );
}

const useStyles = makeStyles(() => ({
  list: { paddingBottom: space[8] },
  body: { padding: gutter, gap: space[3], paddingBottom: space[8] },
}));
