// The root: the chosen server, providers, the saved cache, staying in step with
// the server, sign-in's guard, over-the-air updates, the one sheet host and App
// lock's cover.
import "@/lib/net/focus";

import { QueryClient } from "@tanstack/react-query";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { SplashScreen, Stack, usePathname } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { AppLockFrame } from "@/features/appLock/LockGate";
import { SessionProvider, useSession } from "@/features/auth/session";
import { onSignOut } from "@/features/auth/signOutSteps";
import { clearAllWork } from "@/features/notebooks/working/workingStore";
import { SHEET_CATALOG } from "@/features/sheets/catalog";
import { loadServerChoice, useServerChoiceLoaded } from "@/lib/api/server";
import { useOtherServerLinks } from "@/features/server/otherServerLinks";
import { loadLocale } from "@/lib/i18n/locale";
import { isOnline, onOnlineChange } from "@/lib/net/net";
import { forgetRendering } from "@/lib/render/forget";
import { clear as clearOutbox, flush, onSynced } from "@/lib/outbox/outbox";
import { cacheBuster, cachePersister, sealCache } from "@/lib/storage/cacheStorage";
import { SAVED_CONTRACTS } from "@/features/savedCache/contracts";
import { isContractError } from "@/lib/api/errors";
import { installErrorReports, sendKeptReport } from "@/lib/errors/errorReports";
import { runningBuild } from "@/lib/appVersion/runningBuild";
import { savable } from "@/lib/cache/restore";
import { readTracker } from "@/lib/cache/readTracker";
import { startOnLatestUpdate, updateOnReturn } from "@/lib/updates/updates";
import { SheetHost } from "@/ui/sheets/SheetHost";
import { ThemeProvider, useTheme } from "@/ui/theme/ThemeProvider";
import { ToastHost } from "@/ui/Toast";

/** What the server said last stays on the phone for 7 days. docs/limits.md, "Cache and offline". */
export const CACHE_MAX_AGE_MS = 7 * 24 * 3600_000;
/** Resync every 60 s while the app is in front, and on return and reconnect. docs/limits.md. */
export const RESYNC_MS = 60_000;

// Errors nothing caught, for the server's collector while it takes them, and
// the one that ended the last run (lib/errors/errorReports.ts).
installErrorReports();
void sendKeptReport();

// Offline, requests wait instead of failing; the screen refreshes from the
// server whenever there is a connection.
// An answer that broke its contract (lib/api/answers.ts) is not asked for again at once: the server would
// send the same; the screen shows its error state, and Try again or the next resync asks afresh.
const queryClient = new QueryClient({
  queryCache: readTracker.cache,
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      gcTime: CACHE_MAX_AGE_MS,
      retry: (failures, error) => !isContractError(error) && failures < 1,
      networkMode: "offlineFirst",
      refetchOnReconnect: false,
      refetchOnWindowFocus: false,
    },
    mutations: { networkMode: "offlineFirst" },
  },
});

// "sc:cache", a write a second at most, each saying which server's lists it holds, and checked entry by
// entry against SAVED_CONTRACTS when it comes back (lib/storage/cacheStorage.ts, lib/cache/restore.ts).
const persister = cachePersister({ contracts: SAVED_CONTRACTS, build: runningBuild });

// Staying in step with the server (PedsHub Tools' _layout): send what is
// waiting first, then refresh what is on screen, when the app comes to the
// front, when the connection comes back, and every RESYNC_MS while open.
function resync() {
  if (!isOnline()) return;
  flush().then(() => queryClient.invalidateQueries({ refetchType: "active" }));
}
AppState.addEventListener("change", (s) => {
  if (s === "active") resync();
});
onSynced(() => queryClient.invalidateQueries({ refetchType: "active" }));
onOnlineChange(resync);
setInterval(() => {
  if (AppState.currentState === "active") resync();
}, RESYNC_MS);

// Step 5 of signing out (features/auth/signOutSteps.ts): the saved cache and the outbox.
// A write of the cache asked for before this lands up to a second later: sealed meanwhile (lib/storage/cacheStorage.ts).
onSignOut("cache", async () => {
  forgetRendering();
  sealCache(() => persister.removeClient());
  clearAllWork();
  queryClient.clear();
  await persister.removeClient();
  await clearOutbox();
});
// And once more after the session itself is forgotten (step 7): a screen still
// mounted may have read again with the old token meanwhile, and "me" (the key
// every other one hangs from) must not survive into the next sign-in.
onSignOut("secure", () => queryClient.clear());

// The splash stays up until the chosen server and the stored sign-in are read, so no screen asks a server
// anything before the app knows which one, and has this phone's session.
SplashScreen.preventAutoHideAsync().catch(() => {});
void loadServerChoice();

const TAB_PAGES = new Set(["/", "/notes", "/automations", "/inbox", "/more"]);

function RootNavigator() {
  const { ready, signedIn } = useSession();
  const { colors } = useTheme();
  const [current, setCurrent] = useState(false);
  useEffect(() => {
    // The kept language is read before the first request, so X-Locale is right from the start.
    Promise.all([startOnLatestUpdate(), loadLocale()]).finally(() => setCurrent(true));
  }, []);
  const pathname = usePathname();
  const here = useRef(pathname);
  useEffect(() => {
    here.current = pathname;
  }, [pathname]);
  useEffect(() => updateOnReturn(() => TAB_PAGES.has(here.current)), []);
  // A notes.danvics.com link while another server is chosen opens in the browser (features/server/otherServerLinks.ts).
  useOtherServerLinks(ready && current);
  useEffect(() => {
    if (ready && current) SplashScreen.hide();
  }, [ready, current]);
  if (!ready || !current) return null;
  return (
    // App lock's cover (off by default), over everything but a sheet, which it closes; while it is up
    // the screens under it are hidden from the screen reader too (features/appLock/LockGate.tsx).
    <AppLockFrame signedIn={signedIn}>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
        <Stack.Protected guard={signedIn}>
          <Stack.Screen name="(app)" />
        </Stack.Protected>
        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="signin" options={{ animation: "fade" }} />
        </Stack.Protected>
        <Stack.Screen name="diagram/[key]" options={{ animation: "slide_from_right" }} />
      </Stack>
      <SheetHost catalog={SHEET_CATALOG} />
    </AppLockFrame>
  );
}

export { ErrorBoundary } from "@/ui/ScreenError";

export default function RootLayout() {
  // Nothing is drawn (the splash stays) until the kept choice of server is read: AsyncStorage, a few milliseconds.
  const serverKnown = useServerChoiceLoaded();
  if (!serverKnown) return null;
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <PersistQueryClientProvider
          client={queryClient}
          persistOptions={{
            persister,
            maxAge: CACHE_MAX_AGE_MS,
            // Read once, at the first render: what the restore at start compares with. Each save is stamped
            // with the server chosen at that moment by the persister itself, so a change of server later in
            // this run saves under the new server, never under this one.
            buster: cacheBuster(),
            // Never saved: anything a query marks noPersist (tokens, MCP headers), and anything
            // whose key has no contract to check it by when it comes back (features/savedCache/contracts.ts).
            dehydrateOptions: { shouldDehydrateQuery: (q) => savable(SAVED_CONTRACTS, q) },
          }}
        >
          <ThemeProvider>
            <SessionProvider>
              <ToastHost>
                <RootNavigator />
              </ToastHost>
            </SessionProvider>
          </ThemeProvider>
        </PersistQueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
