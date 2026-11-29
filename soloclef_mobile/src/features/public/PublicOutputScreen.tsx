// A public link to one Studio output (plan §2.8; the web's app/public/[token]
// and features/public-sharing/ui/public-output-view.tsx): read-only and
// signed out. Chats and notebooks cannot be shared, so an output is all a
// link can hold. It shows as its owner sees it in the Studio
// (studio/OutputScreen.tsx): "Studio › Kind" with Back, the title and
// "Shared read-only", then the owner's own viewer for its kind
// (SharedArtifact.tsx) over the link's copy: a mind map to explore,
// flashcards and a quiz to study on the page, a deck's slides, a table's
// grid, a report's reading view with contents, an audio overview's player
// and transcript. Nothing on it leads into the owner's notebook or chat. A
// server that sends only the main file (before `files`) still opens it in
// that viewer. An expired link says so, a revoked or unknown one says it is
// no longer there, anything else that it could not load, with Try again.
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { useWindowDimensions, View } from "react-native";

import { KIND_LABELS, WORDS } from "../../lib/studio/labels";
import { resolvePresentation } from "../../lib/studio/manifest";
import { goBack } from "../../ui/Header";
import { IconButton } from "../../ui/IconButton";
import { Loading } from "../../ui/Problem";
import { Screen } from "../../ui/Screen";
import { Text } from "../../ui/Text";
import { makeStyles, useTheme } from "../../ui/theme/ThemeProvider";
import { gutter, space } from "../../ui/theme/tokens";
import { READING_COLUMN_FROM, READING_COLUMN_PT } from "../studio/OutputScreen";
import { PublicStudioAccess } from "../studio/studioAccess";
import { PublicUnavailable, SharedNotice } from "./PublicParts";
import { publicApi, publicLinkFailure, type PublicSharedOutput } from "./publicApi";
import { SharedArtifact } from "./SharedArtifact";
import { sharedOutputManifest } from "./sharedOutput";

export function PublicOutputScreen({ token }: { token: string }) {
  const link = useQuery({
    queryKey: ["public", "output", token],
    queryFn: () => publicApi.output(token),
    retry: false,
    // A public link is never kept on the phone.
    meta: { noPersist: true },
  });
  const output = link.data?.output;
  return (
    <PublicStudioAccess>
    <Screen edges={["top", "bottom", "left", "right"]} testID="screen-public-output">
      <OutputHeader kind={output?.kind ?? null} format={output?.format ?? null} />
      {link.isError && !link.data ? (
        <PublicUnavailable reason={publicLinkFailure(link.error)} onRetry={() => void link.refetch()} />
      ) : !link.data ? (
        <Loading on={link.isPending} testID="public-loading" />
      ) : (
        <PublicOutput token={token} output={link.data.output} expiresAt={link.data.expires_at} />
      )}
    </Screen>
    </PublicStudioAccess>
  );
}

/** The owner's "Studio › Kind" bar, with Back; just "Studio" until the link has loaded. */
function OutputHeader({ kind, format }: { kind: string | null; format: string | null }) {
  const st = useStyles();
  const kindLabel = kind ? (KIND_LABELS[kind] ?? format ?? "") : "";
  return (
    <View style={st.header} testID="public-header">
      <IconButton icon="back" label={WORDS.back} onPress={goBack} testID="public-header-back" />
      <View style={st.crumbs} accessibilityRole="header" accessible accessibilityLabel={kindLabel ? `Studio, ${kindLabel}` : "Studio"}>
        <Text variant="small" tone="muted" numberOfLines={1} testID="public-output-kind">
          Studio
          {kindLabel ? (
            <>
              {" › "}
              <Text variant="small">{kindLabel}</Text>
            </>
          ) : null}
        </Text>
      </View>
    </View>
  );
}

/** A shared Studio output as its owner sees it: the title, "Shared read-only", then the owner's viewer for its kind. */
function PublicOutput({ token, output, expiresAt }: { token: string; output: PublicSharedOutput; expiresAt: string | null | undefined }) {
  const st = useStyles();
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const manifest = useMemo(() => sharedOutputManifest(token, output), [token, output]);
  // As on the owner's page: on an iPad text reads in a column; pictures, maps and pages use the width.
  const wide = width >= READING_COLUMN_FROM;
  const presentation = resolvePresentation(manifest).kind;
  const fullWidth = presentation === "mindmap" || presentation === "image" || presentation === "interactive" || presentation === "video";
  return (
    <View style={st.fill} testID="public-output">
      <View style={[st.titleBlock, wide && st.column]}>
        <Text variant="heading" accessibilityRole="header" testID="public-output-title">
          {output.title}
        </Text>
        <SharedNotice expiresAt={expiresAt} />
      </View>
      <View style={[st.viewer, { borderTopColor: colors.border }]} testID="public-output-viewer">
        <View style={[st.fill, wide && !fullWidth && st.column]}>
          <SharedArtifact manifest={manifest} title={output.title} kind={output.kind} />
        </View>
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", gap: space[1], minHeight: 52, paddingHorizontal: space[1], borderBottomWidth: 1, borderBottomColor: c.border },
  crumbs: { flex: 1, minWidth: 0 },
  titleBlock: { paddingHorizontal: gutter, paddingTop: space[2], paddingBottom: space[3], gap: space[1] },
  viewer: { flex: 1, borderTopWidth: 1 },
  column: { width: "100%", maxWidth: READING_COLUMN_PT, alignSelf: "center" },
}));
