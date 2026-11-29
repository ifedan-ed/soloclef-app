// A person's picture, or their initials on their colour when they have none
// (the web's rule, lib/account/userAvatar.ts). Decorative: the row around it
// names the person.
import { Image } from "expo-image";
import { useState } from "react";
import { View } from "react-native";

import { userAvatarColor, userInitials } from "../../lib/account/userAvatar";
import { Text } from "../../ui/Text";

export function Avatar({ email, url, size = 64, testID }: { email: string; url?: string | null; size?: number; testID?: string }) {
  const [failed, setFailed] = useState<string | null>(null);
  const round = { width: size, height: size, borderRadius: size / 2 };
  if (url && failed !== url) {
    return <Image source={{ uri: url }} style={round} contentFit="cover" onError={() => setFailed(url)} accessibilityIgnoresInvertColors testID={testID} />;
  }
  return (
    <View style={[round, { backgroundColor: userAvatarColor(email), alignItems: "center", justifyContent: "center" }]} testID={testID}>
      <Text style={{ color: "#ffffff", fontWeight: "600", fontSize: size * 0.34, lineHeight: size * 0.42 }} maxFontSizeMultiplier={1.2}>
        {userInitials(email)}
      </Text>
    </View>
  );
}
