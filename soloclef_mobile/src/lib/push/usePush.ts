// Push, wired into the app while someone is signed in (app/(app)/_layout.tsx):
// the Android channel and the foreground rule at start, this phone's
// registration (register.ts) at start and again when the system hands over a
// new token, a toast in place of a banner while the app is
// in front, and a tap on a push opening its route (deepLinks.ts), or the App
// Store for an update, including
// the push the app was opened from; a tap that arrives before the account is
// known waits for it. A push from
// another server than the one the app is set to now (its `server`, a server
// chosen before that kept this phone's token) is ignored: no toast, not
// followed, and in the foreground not even listed (deepLinks.ts pushIsFrom).
import { router, type Href } from "expo-router";
import { useEffect, useRef, useState } from "react";

import { useAccountScope } from "../../features/settings/account";
import { serverUrl } from "../api/server";
import { useToast } from "../../ui/Toast";
import { openAppStore } from "../appStore/appStore";
import { pushIsFrom, pushTarget } from "./deepLinks";
import { pushNative, type PushTap } from "./native";
import { syncPushRegistration, watchPushToken } from "./register";

type Pending = { href: string };

export function usePushLifecycle(signedIn: boolean) {
  const toast = useToast();
  const handled = useRef<string | null>(null);
  // The tap waiting to be followed, and a count that wakes the effect below when one arrives.
  const pending = useRef<Pending | null>(null);
  const [taps, setTaps] = useState(0);
  const { accountId } = useAccountScope();

  useEffect(() => {
    if (!signedIn || !pushNative.available) return;
    // Read at each push: the server chosen at that moment.
    pushNative.handleInForeground((data) => pushIsFrom(data, serverUrl()));
    pushNative.ensureChannel().catch(() => {});
    // Listening first, so a token the system hands over while this start registers is not missed.
    const unwatch = watchPushToken();
    void syncPushRegistration();
    return unwatch;
  }, [signedIn]);

  useEffect(() => {
    if (!signedIn || !pushNative.available) return;
    const take = (tap: PushTap) => {
      // The same response can arrive from the listener and from lastTap(): once is enough.
      if (handled.current === tap.identifier) return;
      handled.current = tap.identifier;
      pushNative.clearLastTap().catch(() => {});
      // Another server's push: its path is that server's, never opened against this one.
      if (!pushIsFrom(tap.data, serverUrl())) return;
      const target = pushTarget(tap.data);
      // "Soloclef 1.2.0 is out": the App Store opens now; it needs no account, so it does not wait for one.
      if ("appStore" in target) {
        openAppStore();
        return;
      }
      pending.current = target;
      setTaps((n) => n + 1);
    };
    const offTap = pushNative.onTapped(take);
    pushNative.lastTap().then((tap) => {
      if (tap) take(tap);
    });
    const offReceived = pushNative.onReceived((title, data) => {
      if (title && pushIsFrom(data, serverUrl())) toast(title);
    });
    return () => {
      offTap();
      offReceived();
    };
  }, [signedIn, toast]);

  // Follow a tap once the account is known (a cold start reads it first), so the page it opens has an account to read under.
  useEffect(() => {
    const next = pending.current;
    if (!next || !accountId) return;
    pending.current = null;
    router.push(next.href as Href);
  }, [taps, accountId]);
}
