// Which Soloclef server the app talks to. Every call, sign-in, the change stream, push,
// website link, share link and file address is built from serverUrl() at the
// moment it is made, never from a value kept at import.
//
// The default is notes.danvics.com (DEFAULT_SERVER_URL), the server App
// Review signs in to: an install that never chose keeps it with no action,
// and nothing about it is checked or changed. Someone running their own
// Soloclef server chooses it on the sign-in screen or under More (Change
// server, features/server): the choice is kept on this phone (prefs
// "server", AsyncStorage) and read once at start, before the splash goes and
// before anything is asked of a server (src/app/_layout.tsx). Changing it is
// features/server/changeServer.ts: the old server's session and everything
// kept from it go first. docs/auth.md, "The server".
//
// EXPO_PUBLIC_SERVER_URL is read at build time and replaces the default. The
// browser build the e2e tests run is exported with "same-origin": the default
// is then the page's own origin, whose /api, /auth and /users calls the tests
// answer (e2e/fixtures.js).
//
// Universal links are native config (app.json): only notes.danvics.com's
// open in the app (features/server/otherServerLinks.ts).
import { useSyncExternalStore } from "react";
import { Platform } from "react-native";

import { readPref, removePrefs, writePref } from "../storage/prefs";

export const DEFAULT_SERVER_URL = "https://notes.danvics.com";

/** Where a person's choice is kept (lib/storage/prefs.ts): an https origin; nothing for the default. */
export const SERVER_PREF = "server";

export function resolveServerUrl(configured: string | undefined, origin: string | undefined): string {
  const value = (configured ?? "").trim();
  if (value === "same-origin") return (origin ?? "").replace(/\/+$/, "") || DEFAULT_SERVER_URL;
  if (/^https?:\/\//i.test(value)) return value.replace(/\/+$/, "");
  return DEFAULT_SERVER_URL;
}

const pageOrigin = Platform.OS === "web" && typeof window !== "undefined" ? window.location.origin : undefined;

/** This build's default: notes.danvics.com, unless the build named another. */
const BUILT_IN = resolveServerUrl(process.env.EXPO_PUBLIC_SERVER_URL, pageOrigin);

/** A kept choice counts only while it is an https origin and nothing more (features/server/address.ts writes them so). */
export function isServerOrigin(value: unknown): value is string {
  return typeof value === "string" && /^https:\/\/[a-z0-9.-]+(:\d{1,5})?$/.test(value);
}

let chosen: string | null = null;
let loaded = false;
let loading: Promise<string> | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((fn) => fn());

export function defaultServerUrl(): string {
  return BUILT_IN;
}

/** The server every call goes to now: the person's choice, or the default. */
export function serverUrl(): string {
  return chosen ?? BUILT_IN;
}

export function isDefaultServer(url: string = serverUrl()): boolean {
  return url === BUILT_IN;
}

/** The address as a person reads it: "notes.danvics.com" (with its port when it has one). */
export function serverHost(url: string = serverUrl()): string {
  return url.replace(/^[a-z]+:\/\//i, "").replace(/\/.*$/, "");
}

/** A page of this server's website, for what the app hands to the browser (Forgot password, Contact, Privacy). */
export function websiteUrl(path: string): string {
  return `${serverUrl()}${path.startsWith("/") ? "" : "/"}${path}`;
}

/** Reads the kept choice, once a run (the root layout waits for it). Never throws: an unreadable one is the default. */
export function loadServerChoice(): Promise<string> {
  if (loaded) return Promise.resolve(serverUrl());
  if (!loading) {
    loading = readPref<unknown>(SERVER_PREF).then((kept) => {
      // A kept choice that is the default, or no longer an https origin, counts as none.
      if (!loaded) chosen = isServerOrigin(kept) && kept !== BUILT_IN ? kept : null;
      loaded = true;
      emit();
      return serverUrl();
    });
  }
  return loading;
}

export function serverChoiceLoaded(): boolean {
  return loaded;
}

/**
 * Makes `url` the server (null: back to the default) and keeps the choice.
 * Only features/server/changeServer.ts calls this, once the old server's
 * session and everything kept from it are gone.
 */
export async function keepServerChoice(url: string | null): Promise<void> {
  const next = url && url !== BUILT_IN ? url : null;
  if (next !== null && !isServerOrigin(next)) throw new Error("Not an https server address.");
  if (next) await writePref(SERVER_PREF, next);
  else await removePrefs((key) => key === SERVER_PREF);
  chosen = next;
  loaded = true;
  emit();
}

export function onServerChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** The server now, re-rendering when it changes (the sign-in screen, More). */
export function useServerUrl(): string {
  return useSyncExternalStore(onServerChange, serverUrl, serverUrl);
}

/** Whether the kept choice has been read (the root layout keeps the splash up until it has). */
export function useServerChoiceLoaded(): boolean {
  return useSyncExternalStore(onServerChange, serverChoiceLoaded, serverChoiceLoaded);
}

/** Tests only: forget the choice in memory, as a new start would. */
export function resetServerChoiceForTests(): void {
  chosen = null;
  loaded = false;
  loading = null;
  emit();
}
