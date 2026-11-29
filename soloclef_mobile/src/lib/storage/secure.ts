// The phone's Keychain / Keystore (expo-secure-store), for what only this
// device may read: the refresh token. The browser build (tests only) keeps it
// in localStorage under "sc:".
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

const web = Platform.OS === "web";

// Readable after the first unlock, and never moved to another device: an
// iCloud or computer backup restored onto a new phone does not bring it.
const OPTIONS: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };

export async function loadSecure(key: string): Promise<string | null> {
  if (web) {
    try { return globalThis.localStorage?.getItem(`sc:${key}`) ?? null; } catch { return null; }
  }
  try { return await SecureStore.getItemAsync(key, OPTIONS); } catch { return null; }
}

export async function saveSecure(key: string, value: string): Promise<void> {
  if (web) {
    try { globalThis.localStorage?.setItem(`sc:${key}`, value); } catch { /* private mode: this page only */ }
    return;
  }
  await SecureStore.setItemAsync(key, value, OPTIONS);
}

export async function removeSecure(key: string): Promise<void> {
  if (web) {
    try { globalThis.localStorage?.removeItem(`sc:${key}`); } catch { /* nothing kept */ }
    return;
  }
  await SecureStore.deleteItemAsync(key, OPTIONS);
}

// The iPhone's Keychain outlives a deleted app; the app's own storage does
// not. A session found by a fresh install (nothing in AsyncStorage yet)
// belongs to whoever had the app before, and is forgotten (PedsHub Tools'
// storage.ts).
const INSTALLED = "sc:installed";
export async function forgetLeftovers(keys: string[]): Promise<void> {
  if (web) return;
  try {
    if (await AsyncStorage.getItem(INSTALLED)) return;
    await Promise.all(keys.map((k) => removeSecure(k)));
    await AsyncStorage.setItem(INSTALLED, "1");
  } catch {
    // Storage unreadable: the session stays as it is.
  }
}
