// How this phone is named in the account's list of signed-in devices (B3):
// its model, as the phone reports it.
import * as Device from "expo-device";
import { Platform } from "react-native";
import { APP_NAME } from "../../lib/appName/appName";

export function deviceLabel(): string {
  const model = Device.modelName || (Platform.OS === "ios" ? "iPhone" : Platform.OS === "android" ? "Android phone" : "Browser");
  return `${model} · ${APP_NAME} app`.slice(0, 100);
}
