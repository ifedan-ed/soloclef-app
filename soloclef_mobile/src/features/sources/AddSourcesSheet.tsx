// Add sources (plan §2.2): every way in, on pages of one sheet. Files,
// Photos, the camera and a folder open the system's picker only once this
// sheet has gone (the one-modal rule), and the sheet comes back on its Upload
// page with what was picked, where the parser and Vision choices are made
// before anything uploads (as on the web). From your library, Google
// Drive, Nextcloud and Paste a link are pages of this sheet; Search the web
// is the Research page. Over 100 MB on mobile data asks first, on a page too.
import { router } from "expo-router";
import { useState } from "react";
import { ScrollView, View } from "react-native";

import { formatBytes } from "../../lib/files/bytes";
import { FOLDER_PICKER_AVAILABLE, pickFolder } from "../../lib/files/pickFolder";
import { pickDocuments, pickPhotos, takePhoto } from "../../lib/files/pickFiles";
import { type PickedFile, splitOversized } from "../../lib/files/picked";
import { Button } from "../../ui/Button";
import type { IconName } from "../../ui/Icon";
import { ListRow } from "../../ui/ListRow";
import { SheetHeader } from "../../ui/sheets/Sheet";
import type { SheetContentProps } from "../../ui/sheets/SheetHost";
import { useSheetPages } from "../../ui/sheets/SheetPages";
import { sheets } from "../../ui/sheets/sheetQueue";
import { Text } from "../../ui/Text";
import { makeStyles } from "../../ui/theme/ThemeProvider";
import { gutter, space } from "../../ui/theme/tokens";
import { useToast } from "../../ui/Toast";
import { DrivePage } from "./add/DrivePage";
import { LinkPage } from "./add/LinkPage";
import { NextcloudPage } from "./add/NextcloudPage";
import { type Picked, UploadPage } from "./add/UploadPage";
import { LibraryPage } from "./add/LibraryPage";
import { driveReturnText, driveStartFailure, pickInDrive } from "./drive/driveHandoff";
import { useNotebookSources, useSourceMutations, useSourceScope } from "./sourceQueries";

type Page = "menu" | "upload" | "library" | "drive" | "nextcloud" | "link" | "mobile-data";

export type AddSourcesProps = { notebookId: number; picked?: Picked };

type Way = { key: string; label: string; detail: string; icon: IconName; run: (ctx: Ctx) => void };
type Ctx = { close: (after?: () => void) => void; push: (page: Page) => void; notebookId: number; toast: (m: string, o?: { error?: boolean }) => void };

/** Opens a picker once the sheet has gone, then brings the sheet back on Upload with the pick. */
function pickThenReopen(ctx: Ctx, pick: () => Promise<PickedFile[]>, nothing: string) {
  ctx.close(() => {
    pick()
      .then((files) => {
        if (!files.length) return;
        const { ok, oversized } = splitOversized(files);
        if (oversized.length) ctx.toast(`${oversized.length === 1 ? `“${oversized[0].name}” is` : `${oversized.length} files are`} over 500 MB and can't be uploaded.`, { error: true });
        if (!ok.length) return;
        sheets.open("add-sources", { notebookId: ctx.notebookId, picked: { files: ok } } satisfies AddSourcesProps);
      })
      .catch(() => ctx.toast(nothing, { error: true }));
  });
}

const WAYS: Way[] = [
  { key: "upload", label: "Upload files", detail: "From the Files app; several at once", icon: "upload", run: (ctx) => pickThenReopen(ctx, () => pickDocuments(), "Couldn't open your files.") },
  { key: "photos", label: "Photos", detail: "Pictures and videos from your library", icon: "photos", run: (ctx) => pickThenReopen(ctx, pickPhotos, "Couldn't open your photos.") },
  { key: "camera", label: "Take a photo", detail: "A page, a whiteboard, a label", icon: "camera", run: (ctx) => pickThenReopen(ctx, takePhoto, "Couldn't open the camera.") },
  {
    key: "folder",
    label: "Folder",
    detail: FOLDER_PICKER_AVAILABLE ? "Keeps the folder's structure" : "Pick many files instead",
    icon: "folder",
    run: (ctx) => {
      if (!FOLDER_PICKER_AVAILABLE) return pickThenReopen(ctx, () => pickDocuments(), "Couldn't open your files.");
      ctx.close(() => {
        pickFolder()
          .then((folder) => {
            if (!folder) return;
            if (!folder.files.length) return ctx.toast("That folder has no files.", { error: true });
            const { ok, oversized } = splitOversized(folder.files);
            if (oversized.length) ctx.toast(`${oversized.length} ${oversized.length === 1 ? "file is" : "files are"} over 500 MB and left out.`, { error: true });
            if (!ok.length) return;
            sheets.open("add-sources", { notebookId: ctx.notebookId, picked: { files: ok, folder: { name: folder.name, skipped: folder.skipped } } } satisfies AddSourcesProps);
          })
          .catch(() => ctx.toast("Couldn't open that folder.", { error: true }));
      });
    },
  },
  { key: "library", label: "From your library", detail: "Documents and folders already here", icon: "layers", run: (ctx) => ctx.push("library") },
  { key: "drive", label: "Google Drive", detail: "Google's own picker, in the browser", icon: "drive", run: (ctx) => ctx.push("drive") },
  { key: "nextcloud", label: "Nextcloud", detail: "Browse and search your files", icon: "cloud", run: (ctx) => ctx.push("nextcloud") },
  { key: "link", label: "Paste a link", detail: "A web page or a YouTube video", icon: "link", run: (ctx) => ctx.push("link") },
  { key: "research", label: "Search the web", detail: "Find new sources: web, platforms, academic", icon: "search", run: (ctx) => ctx.close(() => router.push({ pathname: "/notebook/[id]/research", params: { id: String(ctx.notebookId) } })) },
];

const TITLES: Record<Exclude<Page, "menu">, string> = { upload: "Upload", library: "From your library", drive: "Google Drive", nextcloud: "Nextcloud", link: "Paste a link", "mobile-data": "On mobile data" };

export function AddSourcesSheet({ props, close }: SheetContentProps<AddSourcesProps>) {
  const { notebookId, picked } = props;
  const st = useStyles();
  const pages = useSheetPages<Page>(picked ? "upload" : "menu");
  const toast = useToast();
  const scope = useSourceScope(notebookId);
  const sources = useNotebookSources(scope);
  const { add, refresh } = useSourceMutations(scope);
  const [mobileAsk, setMobileAsk] = useState<{ bytes: number; go: () => void } | null>(null);
  const ctx: Ctx = { close, push: pages.push, notebookId, toast };
  const existing = new Set((sources.data ?? []).map((s) => `${s.kind}-${s.target_id}`));

  if (pages.page === "menu") {
    return (
      <View>
        <SheetHeader title="Add sources" onClose={() => close()} testID="add-sources" />
        <ScrollView>
          {WAYS.map((way) => (
            <ListRow key={way.key} icon={way.icon} label={way.label} detail={way.detail} testID={`add-sources-${way.key}`} onPress={() => way.run(ctx)} />
          ))}
        </ScrollView>
      </View>
    );
  }

  const page = pages.page;
  const back = page === "upload" && picked ? undefined : pages.back;
  return (
    <View style={st.fill}>
      <SheetHeader title={TITLES[page]} onBack={back} onClose={() => close()} testID={`add-sources-${page}`} />
      {!scope ? (
        <Text tone="muted" style={st.pad}>
          Loading…
        </Text>
      ) : page === "upload" && picked ? (
        <UploadPage
          scope={scope}
          picked={picked}
          onAddMore={() => pickThenReopen({ ...ctx, notebookId }, () => pickDocuments().then((more) => [...picked.files, ...more]), "Couldn't open your files.")}
          onDone={(count) => close(() => toast(`Uploading ${count === 1 ? "1 file" : `${count} files`}. ${count === 1 ? "It appears" : "They appear"} in Sources as ${count === 1 ? "it lands" : "they land"}.`))}
          onAskMobileData={(bytes, go) => {
            setMobileAsk({ bytes, go });
            pages.push("mobile-data");
          }}
        />
      ) : page === "mobile-data" && mobileAsk ? (
        <View style={st.pad}>
          <Text>Upload {formatBytes(mobileAsk.bytes)} on mobile data? Wi-Fi would spare your data plan.</Text>
          <Button label="Upload now" onPress={mobileAsk.go} testID="add-sources-mobile-data-go" />
          <Button kind="ghost" label="Wait for Wi-Fi" onPress={() => close(() => toast("Nothing uploaded. Add the files again on Wi-Fi."))} testID="add-sources-mobile-data-wait" />
        </View>
      ) : page === "library" ? (
        <LibraryPage
          scope={scope}
          existing={existing}
          adding={add.isPending}
          onAdd={(targets) =>
            add.mutate(targets, {
              onSuccess: () => close(() => toast(targets.length === 1 ? "1 source added." : `${targets.length} sources added.`)),
              onError: () => toast("Couldn't add the sources.", { error: true }),
            })
          }
        />
      ) : page === "drive" ? (
        <DrivePage
          scope={scope}
          onPick={() =>
            close(() =>
              sheets.whenClear(() => {
                pickInDrive(scope)
                  .then((back) => {
                    if (back === "cancelled") return;
                    const said = driveReturnText(back);
                    toast(said.text, { error: said.error });
                    refresh();
                  })
                  .catch((error: unknown) => toast(driveStartFailure(error), { error: true }));
              }),
            )
          }
        />
      ) : page === "nextcloud" ? (
        <NextcloudPage
          scope={scope}
          onImported={(added, skipped) =>
            close(() => {
              toast(`${added === 1 ? "Adding 1 source" : `Adding ${added} sources`}${skipped ? `; ${skipped} skipped (unsupported type or too large)` : ""}.`);
              refresh();
            })
          }
        />
      ) : page === "link" ? (
        <LinkPage scope={scope} onAdded={() => close(() => toast("Page added. It's being read and will be ready in your sources shortly."))} onResearch={() => close(() => router.push({ pathname: "/notebook/[id]/research", params: { id: String(notebookId) } }))} />
      ) : (
        <Text tone="muted" style={st.pad}>
          Nothing picked.
        </Text>
      )}
    </View>
  );
}

const useStyles = makeStyles(() => ({
  fill: { flex: 1, minHeight: 0 },
  pad: { padding: gutter, gap: space[3] },
}));
