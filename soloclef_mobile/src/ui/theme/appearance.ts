// Light, dark, or the phone's own setting (More → Appearance), remembered on
// the phone. It is not the account's: another phone keeps its own.
import { readPref, writePref } from "../../lib/storage/prefs";

export type Appearance = "system" | "light" | "dark";

const KEY = "appearance";

export async function loadAppearance(): Promise<Appearance> {
  const value = await readPref<string>(KEY);
  return value === "light" || value === "dark" ? value : "system";
}

export function saveAppearance(value: Appearance): Promise<void> {
  return writePref(KEY, value);
}

export function resolveScheme(appearance: Appearance, system: string | null | undefined): "light" | "dark" {
  if (appearance === "light" || appearance === "dark") return appearance;
  return system === "dark" ? "dark" : "light";
}
