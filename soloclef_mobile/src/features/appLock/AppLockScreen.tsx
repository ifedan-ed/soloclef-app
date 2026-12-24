// More → App lock (plan decision 13): Face ID, Touch ID or the phone's
// fingerprint before the app shows anything, off by default; how long the
// app may be away before it locks again; and whether the app switcher shows
// a cover instead of the screen. Turning the lock on asks the phone to
// unlock once, so nobody locks themselves out with a lock the phone can't do.
import * as LocalAuthentication from "expo-local-authentication";
import { useEffect, useState } from "react";
import { Platform, ScrollView } from "react-native";

import { APP_NAME } from "../../lib/appName/appName";
import { usePref } from "../../lib/storage/usePref";
import { Header } from "../../ui/Header";
import { Screen } from "../../ui/Screen";
import { Segmented } from "../../ui/Segmented";
import { SwitchRow } from "../../ui/SwitchRow";
import { Text } from "../../ui/Text";
import { useToast } from "../../ui/Toast";
import { makeStyles } from "../../ui/theme/ThemeProvider";
import { gutter, space } from "../../ui/theme/tokens";
import { useColumn } from "../../ui/layout/useWide";
import { DEFAULT_GRACE_SECONDS, GRACE_LABELS, GRACE_OPTIONS, LOCK_BLUR_PREF, LOCK_ENABLED_PREF, LOCK_GRACE_PREF, lockName, type GraceSeconds } from "./appLock";
import { lockState } from "./lockState";

type Ability = { available: boolean; name: string; reason?: string };

async function ability(): Promise<Ability> {
  if (Platform.OS === "web") return { available: false, name: "Face ID", reason: "App lock needs a phone." };
  try {
    if (!(await LocalAuthentication.hasHardwareAsync())) return { available: false, name: "Face ID", reason: "This phone has no Face ID, Touch ID or fingerprint reader." };
    const types = await LocalAuthentication.supportedAuthenticationTypesAsync();
    const names = types.map((t) => (t === LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION ? "facial" : t === LocalAuthentication.AuthenticationType.FINGERPRINT ? "fingerprint" : "iris") as "facial" | "fingerprint" | "iris");
    const name = lockName(names, Platform.OS);
    if (!(await LocalAuthentication.isEnrolledAsync())) return { available: false, name, reason: `Set up ${name} in the phone's Settings first.` };
    return { available: true, name };
  } catch {
    return { available: false, name: "Face ID", reason: "App lock isn't available on this phone." };
  }
}

export function AppLockScreen() {
  const st = useStyles();
  const column = useColumn();
  const toast = useToast();
  const [can, setCan] = useState<Ability | null>(null);
  const [enabled, setEnabled] = usePref<boolean>(LOCK_ENABLED_PREF, false);
  const [grace, setGrace] = usePref<number>(LOCK_GRACE_PREF, DEFAULT_GRACE_SECONDS);
  const [blur, setBlur] = usePref<boolean>(LOCK_BLUR_PREF, true);
  useEffect(() => {
    ability().then(setCan);
  }, []);

  const toggle = async (on: boolean) => {
    if (!on) {
      setEnabled(false);
      return;
    }
    if (!can?.available) {
      toast(can?.reason ?? "App lock isn't available on this phone.", { error: true });
      return;
    }
    const result = await LocalAuthentication.authenticateAsync({ promptMessage: "Confirm to turn on App lock", cancelLabel: "Cancel" }).catch(() => ({ success: false }) as const);
    if (result.success) {
      // The phone just said yes: the lock starts open, not locked.
      lockState.markUnlocked();
      setEnabled(true);
      toast("App lock is on");
    } else toast("App lock stays off: the phone didn't unlock.", { error: true });
  };

  const graceValue = (GRACE_OPTIONS as readonly number[]).includes(grace ?? DEFAULT_GRACE_SECONDS) ? ((grace ?? DEFAULT_GRACE_SECONDS) as GraceSeconds) : DEFAULT_GRACE_SECONDS;

  return (
    <Screen edges={["top", "bottom", "left", "right"]} testID="screen-you-app-lock">
      <Header title="App lock" />
      <ScrollView contentContainerStyle={[st.body, column]}>
        <SwitchRow
          label={`Require ${can?.name ?? "Face ID"}`}
          detail={can?.available === false ? can.reason : `${APP_NAME} asks before it shows anything, after a restart and after being away.`}
          value={enabled ?? false}
          onChange={(v) => void toggle(v)}
          disabled={can === null || (!can.available && !enabled)}
          testID="app-lock-enabled"
        />
        <Text variant="label" accessibilityRole="header">
          Lock again
        </Text>
        <Segmented<`${GraceSeconds}`>
          value={`${graceValue}`}
          onChange={(v) => setGrace(Number(v))}
          label="Lock again after being away"
          testID="app-lock-grace"
          options={GRACE_OPTIONS.map((s) => ({ value: `${s}`, label: GRACE_LABELS[s], testID: `app-lock-grace-${s}` }))}
        />
        <Text variant="caption" tone="muted">
          How long the app may be in the background before it asks again. A restart always asks.
        </Text>
        <SwitchRow label="Hide in the app switcher" detail={`The app switcher shows ${APP_NAME}'s logo instead of your notebooks while the lock is on.`} value={blur ?? true} onChange={setBlur} disabled={!enabled} testID="app-lock-blur" />
        <Text variant="caption" tone="muted">
          Off by default. The lock is this phone&apos;s: it doesn&apos;t sign you out, and your other phones keep their own setting.
        </Text>
      </ScrollView>
    </Screen>
  );
}

const useStyles = makeStyles(() => ({
  body: { padding: gutter, gap: space[3], paddingBottom: space[8] },
}));
