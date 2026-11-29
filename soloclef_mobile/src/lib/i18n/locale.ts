// The language of the app (More → Appearance → Language): the web's six
// (the website's components/LanguageSwitcher.tsx), kept on this phone like
// the web keeps it in localStorage, and sent to the server as X-Locale so
// what the server words (plan names, usage labels, its messages) comes back
// in it. The first start takes the phone's language when it is one of the
// six. The app's own words are English only: no message catalogue yet (the
// web's is the website's messages/*.json through next-intl), so this is
// "Partial" in docs/coverage.md and README's "Not built yet".
// tests/locale-web.test.ts holds the list to the web's.
import { getLocales } from "expo-localization";
import { useSyncExternalStore } from "react";

import { readPref, writePref } from "../storage/prefs";

export const LANGUAGES = [
  { code: "en", name: "English" },
  { code: "es", name: "Español" },
  { code: "pt", name: "Português" },
  { code: "hi", name: "हिन्दी" },
  { code: "zh", name: "简体中文" },
  { code: "ko", name: "한국어" },
] as const;

export type LocaleCode = (typeof LANGUAGES)[number]["code"];

export const DEFAULT_LOCALE: LocaleCode = "en";

const KEY = "locale";

export function isLocale(value: unknown): value is LocaleCode {
  return LANGUAGES.some((l) => l.code === value);
}

/** The phone's own language, if it is one of the six; otherwise English. */
export function phoneLocale(languageCodes: (string | null | undefined)[] = getLocales().map((l) => l.languageCode)): LocaleCode {
  for (const code of languageCodes) {
    const short = (code ?? "").toLowerCase().split("-")[0];
    if (isLocale(short)) return short;
  }
  return DEFAULT_LOCALE;
}

let current: LocaleCode = DEFAULT_LOCALE;
let loaded = false;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((fn) => fn());
}

/** Reads the kept language once; until then the phone's. */
export async function loadLocale(): Promise<LocaleCode> {
  if (loaded) return current;
  const kept = await readPref<string>(KEY);
  current = isLocale(kept) ? kept : phoneLocale();
  loaded = true;
  emit();
  return current;
}

export function currentLocale(): LocaleCode {
  return current;
}

export function setLocale(code: LocaleCode): void {
  current = code;
  loaded = true;
  emit();
  void writePref(KEY, code);
}

export function useLocale(): LocaleCode {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      if (!loaded) void loadLocale();
      return () => {
        listeners.delete(fn);
      };
    },
    () => current,
    () => current,
  );
}

/** The header every request carries, so the server words things in this language. */
export function localeHeaders(): Record<string, string> {
  return { "X-Locale": current };
}
