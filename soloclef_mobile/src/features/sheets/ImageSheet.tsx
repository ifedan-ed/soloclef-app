// A picture full screen (plan §3.5, the web's ImageZoom): a picture in an
// answer, one sent with a question, a generated image. It pans with one
// finger and zooms with two on both platforms (ui/PanZoom.tsx, as Studio's
// infographic), with Zoom out, Fit and Zoom in for those who can't pinch,
// and Share: a server file with this phone's session (downloadPath), a
// picture from the web without one (shareUrl), handed to the share sheet
// once this sheet has gone (Save Image, AirDrop, another app).
import { Image } from "expo-image";
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";

import { Button } from "../../ui/Button";
import { PanZoom, type PanZoomHandle } from "../../ui/PanZoom";
import { sheets } from "../../ui/sheets/sheetQueue";
import type { SheetContentProps } from "../../ui/sheets/SheetHost";
import { SheetHeader } from "../../ui/sheets/Sheet";
import { makeStyles } from "../../ui/theme/ThemeProvider";
import { gutter, space } from "../../ui/theme/tokens";
import { useToast } from "../../ui/Toast";

export type ImageProps = {
  uri: string;
  headers?: Record<string, string>;
  alt: string;
  /** A server path to fetch with the session for Share (a generated image). */
  downloadPath?: string;
  /** A picture on the web, fetched without the session for Share (a picture in an answer). */
  shareUrl?: string;
  filename?: string;
};

/** The picture's own file name from its address, for Share. */
export function imageFilename(url: string, fallback = "image.png"): string {
  const last = decodeURIComponent((url.split(/[?#]/)[0].split("/").pop() ?? "").trim());
  return /\.(png|jpe?g|gif|webp|heic|svg)$/i.test(last) ? last : fallback;
}

export function ImageSheet({ props, close }: SheetContentProps<ImageProps>) {
  const st = useStyles();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const zoom = useRef<PanZoomHandle>(null);
  const fit = size && viewport.width ? Math.min(viewport.width / size.width, viewport.height / size.height) : 1;
  const fitted = size && viewport.width ? { x: (viewport.width - size.width * fit) / 2, y: (viewport.height - size.height * fit) / 2, k: fit } : { x: 0, y: 0, k: 1 };
  useEffect(() => {
    if (size && viewport.width) zoom.current?.setView(fitted, false);
    // Only a new picture or a new viewport refits it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size, viewport.width, viewport.height]);

  const shareable = !!props.downloadPath || (!!props.shareUrl && /^https?:\/\//i.test(props.shareUrl));
  const share = () => {
    setBusy(true);
    close(() =>
      sheets.whenClear(() => {
        import("../../lib/files/download")
          .then(({ downloadAndShare, downloadPublicAndShare }) =>
            props.downloadPath ? downloadAndShare(props.downloadPath, props.filename ?? "image.png") : downloadPublicAndShare(props.shareUrl!, props.filename ?? imageFilename(props.shareUrl!)),
          )
          .catch((e) => toast(e instanceof Error && e.message ? e.message : "Couldn't share the picture.", { error: true }))
          .finally(() => setBusy(false));
      }),
    );
  };
  return (
    <View style={st.tall}>
      <SheetHeader title={props.alt.slice(0, 60) || "Picture"} onClose={() => close()} testID="image" />
      <View style={st.canvas}>
        <PanZoom ref={zoom} initial={fitted} onLayout={(e) => setViewport({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })} testID="image-zoom">
          <Image
            source={{ uri: props.uri, headers: props.headers }}
            style={size ? { width: size.width, height: size.height } : { width: viewport.width || 1, height: viewport.height || 1 }}
            contentFit="contain"
            accessible
            accessibilityRole="image"
            accessibilityLabel={props.alt || "Picture"}
            onLoad={(e) => e.source.width > 0 && e.source.height > 0 && setSize({ width: e.source.width, height: e.source.height })}
            testID="image-full"
          />
        </PanZoom>
      </View>
      <View style={st.bar}>
        <Button small kind="outline" icon="zoomOut" label="Zoom out" onPress={() => zoom.current?.zoomBy(0.8)} testID="image-sheet-zoom-out" />
        <Button small kind="outline" icon="fit" label="Fit" onPress={() => zoom.current?.setView(fitted)} testID="image-sheet-fit" />
        <Button small kind="outline" icon="zoomIn" label="Zoom in" onPress={() => zoom.current?.zoomBy(1.25)} testID="image-sheet-zoom-in" />
        {shareable ? <Button small kind="secondary" icon="share" label="Share" busy={busy} onPress={share} testID="image-share" /> : null}
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  tall: { flex: 1, minHeight: 0 },
  canvas: { flex: 1, minHeight: 0, overflow: "hidden" },
  bar: { flexDirection: "row", flexWrap: "wrap", gap: space[2], paddingHorizontal: gutter, paddingVertical: space[3], justifyContent: "center", borderTopWidth: 1, borderTopColor: c.border },
}));
