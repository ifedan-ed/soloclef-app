// The lock itself (AppLockScreen.tsx turns it on; lockState.ts keeps whether
// it is locked). With the lock on, the app starts locked and locks again
// after being in the background at least the grace (appLock.ts). While
// locked, or while the app is away with "Hide in the app switcher" on, an
// opaque cover with the logo sits over everything, so the app switcher shows
// nothing of the account. Locked and in front, the phone's prompt opens by
// itself; Unlock asks again.
//
// A sheet is a native modal, which no view can cover: when the lock engages,
// the open sheet is closed first (a new API key not yet copied is lost, as
// closing its sheet loses it). Android's app switcher may take its picture
// before the cover is drawn; the cover is best effort there. Nothing on the
// web build, which has no lock.
//
// The cover is drawn over the screens, which stay mounted, so the screens
// themselves are hidden from the screen reader whenever the cover is up (or
// the setting is still being read): accessibilityViewIsModal is iOS only, and
// TalkBack would otherwise swipe past the cover into the notebooks under it.
// AppLockFrame wraps the navigator for that: importantForAccessibility
// "no-hide-descendants" (Android) and accessibilityElementsHidden (iOS).
import { useEffect, useSyncExternalStore, type ReactNode } from "react";
import { AppState, Image, Platform, StyleSheet, View } from "react-native";

import { APP_NAME } from "../../lib/appName/appName";
import { usePref } from "../../lib/storage/usePref";
import { Button } from "../../ui/Button";
import { sheets } from "../../ui/sheets/sheetQueue";
import { Text } from "../../ui/Text";
import { useTheme } from "../../ui/theme/ThemeProvider";
import { radius, space } from "../../ui/theme/tokens";
import { DEFAULT_GRACE_SECONDS, LOCK_BLUR_PREF, LOCK_ENABLED_PREF, LOCK_GRACE_PREF } from "./appLock";
import { lockState } from "./lockState";

type CoverState = "none" | "reading" | "cover";

/** The lock's state and its effects: whether the cover (or the blank while the setting is read) is up. */
function useAppLock(signedIn: boolean) {
  const [enabled] = usePref<boolean>(LOCK_ENABLED_PREF, false);
  const [grace] = usePref<number>(LOCK_GRACE_PREF, DEFAULT_GRACE_SECONDS);
  const [blur] = usePref<boolean>(LOCK_BLUR_PREF, true);
  const snap = useSyncExternalStore(lockState.subscribe, lockState.snapshot, lockState.snapshot);
  const on = Platform.OS !== "web" && signedIn && enabled === true;
  // Until the setting is read (a few ms at start), nothing of the account shows: it may be on.
  const unknown = Platform.OS !== "web" && signedIn && enabled === undefined;
  const locked = on && snap.locked;

  // The app's comings and goings (an outside system: the store follows it).
  useEffect(() => {
    if (!on) return;
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") lockState.noteBack(Date.now(), grace ?? DEFAULT_GRACE_SECONDS);
      else lockState.noteAway(Date.now(), s === "background");
    });
    return () => sub.remove();
  }, [on, grace]);

  // Locked and in front: close any sheet (it would sit above the cover) and ask at once.
  useEffect(() => {
    if (!locked || snap.asking || snap.problem || AppState.currentState !== "active") return;
    if (sheets.busy) sheets.close();
    void lockState.ask();
  }, [locked, snap.asking, snap.problem]);

  const cover: CoverState = unknown ? "reading" : on && (locked || (snap.away && blur !== false)) ? "cover" : "none";
  return { cover, locked, snap };
}

/**
 * The app's screens and sheet host (children) with App lock's cover over them.
 * While the cover is up, the screens under it are out of the accessibility tree.
 */
export function AppLockFrame({ signedIn, children }: { signedIn: boolean; children: ReactNode }) {
  const lock = useAppLock(signedIn);
  const hidden = lock.cover !== "none";
  return (
    <>
      <View style={st.content} importantForAccessibility={hidden ? "no-hide-descendants" : "auto"} accessibilityElementsHidden={hidden} testID="app-lock-content">
        {children}
      </View>
      <LockCover cover={lock.cover} locked={lock.locked} snap={lock.snap} />
    </>
  );
}

function LockCover({ cover, locked, snap }: ReturnType<typeof useAppLock>) {
  const { colors } = useTheme();
  if (cover === "reading") return <View style={[StyleSheet.absoluteFill, st.cover, { backgroundColor: colors.bg }]} testID="app-lock-reading" />;
  if (cover === "none") return null;
  return (
    <View style={[StyleSheet.absoluteFill, st.cover, { backgroundColor: colors.bg }]} testID="app-lock-cover" accessibilityViewIsModal>
      <Image source={require("../../../assets/images/icon.png")} style={st.logo} accessibilityIgnoresInvertColors accessible={false} />
      {locked ? (
        <>
          <Text variant="subheading" accessibilityRole="header">
            {APP_NAME} is locked
          </Text>
          {snap.problem ? (
            <Text tone="danger" accessibilityRole="alert" testID="app-lock-problem">
              {snap.problem}
            </Text>
          ) : null}
          <Button label="Unlock" icon="lock" busy={snap.asking} onPress={() => void lockState.ask()} testID="app-lock-unlock" />
        </>
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  content: { flex: 1 },
  cover: { alignItems: "center", justifyContent: "center", gap: space[4], padding: space[8], zIndex: 1000, elevation: 1000 },
  logo: { width: 88, height: 88, borderRadius: radius.lg + 4 },
});
