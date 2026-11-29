// An image in an answer: the web's card (components/assistant-ui/
// markdown-text.tsx, MarkdownImage): the picture at most 320 pt tall, then
// its alt text and the site it comes from, and Open. Drawn by expo-image at
// the picture's own proportions once it has loaded. Only web addresses and
// inline pictures (data:image/…) are drawn; anything else is its alt text.
// A tap on the picture opens it full screen (the web's ImageZoom): the
// "image" sheet (features/sheets/ImageSheet.tsx), which pans, pinches and
// shares; Open shows its page in the browser sheet.
import { Image } from "expo-image";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { hostname } from "../../lib/render/citations";
import { IconButton } from "../IconButton";
import { sheets } from "../sheets/sheetQueue";
import { useMarkdown } from "./context";
import { useMarkdownStyles } from "./styles";

/** An image is drawn at most this tall (points): the web's max-h-[20rem]. */
const MAX_HEIGHT = 320;

export function drawable(url: string): boolean {
  return /^https?:\/\//i.test(url) || /^data:image\/(png|jpe?g|gif|webp);base64,/i.test(url);
}

export function ImageBlock({ url, alt }: { url: string; alt: string }) {
  const st = useMarkdownStyles();
  const { onLink } = useMarkdown();
  const [aspect, setAspect] = useState(4 / 3);
  const [width, setWidth] = useState(0);
  const domain = /^https?:/i.test(url) ? hostname(url) : null;
  const shown = alt && alt !== "Image" ? alt : null;
  const height = width ? Math.min(MAX_HEIGHT, width / aspect) : 200;
  return (
    <View style={st.image} onLayout={(e) => setWidth(e.nativeEvent.layout.width)} testID="md-image">
      <Pressable
        onPress={() => sheets.open("image", { uri: url, alt: alt || "Image", ...(/^https?:/i.test(url) ? { shareUrl: url } : {}) })}
        accessibilityRole="imagebutton"
        accessibilityLabel={`${alt || "Image"}. Opens full screen`}
        testID="md-image-zoom"
      >
        <Image
          source={{ uri: url }}
          style={{ width: "100%", height }}
          contentFit="contain"
          accessibilityLabel={alt || "Image"}
          onLoad={(e) => {
            const { width: w, height: h } = e.source;
            if (w && h) setAspect(w / h);
          }}
        />
      </Pressable>
      {shown || domain ? (
        <View style={st.imageCaption}>
          <View style={{ flex: 1, minWidth: 0 }}>
            {shown ? <Text style={st.imageAlt} numberOfLines={2}>{shown}</Text> : null}
            {domain ? <Text style={st.imageDomain} numberOfLines={1}>{domain}</Text> : null}
          </View>
          {domain && onLink ? <IconButton icon="openOutside" size={16} label="Open the image" onPress={() => onLink(url)} testID="md-image-open" /> : null}
        </View>
      ) : null}
    </View>
  );
}
