// Small things the app remembers on the phone (AsyncStorage, "sc:" keys):
// the theme, the last notebook. Nothing secret: the
// session is in lib/storage/session.ts. Reads never throw; a write that fails
// leaves the old value (the next start uses it).
import AsyncStorage from "@react-native-async-storage/async-storage";

export async function readPref<T>(key: string): Promise<T | null> {
  try {
    const raw = await AsyncStorage.getItem(`sc:${key}`);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export async function writePref(key: string, value: unknown): Promise<void> {
  try {
    await AsyncStorage.setItem(`sc:${key}`, JSON.stringify(value));
  } catch {
    // Storage full or unreadable: the old value stays.
  }
}

/** Every kept setting whose key (without "sc:") matches, by key. */
export async function readPrefs(match: (key: string) => boolean): Promise<Record<string, unknown>> {
  try {
    const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith("sc:") && match(k.slice(3)));
    const out: Record<string, unknown> = {};
    for (const [key, raw] of await AsyncStorage.multiGet(keys)) {
      if (!raw) continue;
      try {
        out[key.slice(3)] = JSON.parse(raw);
      } catch {
        // Unreadable: left out.
      }
    }
    return out;
  } catch {
    return {};
  }
}

export async function removePrefs(match: (key: string) => boolean): Promise<void> {
  try {
    const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith("sc:") && match(k.slice(3)));
    if (keys.length) await AsyncStorage.multiRemove(keys);
  } catch {
    // Unreadable: nothing to remove.
  }
}
