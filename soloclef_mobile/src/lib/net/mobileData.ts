// Whether the phone is on mobile data right now, so a big upload can be
// warned about first (plan §5: a warning above 100 MB on mobile data). The
// browser build and a phone on Wi-Fi say no.
import NetInfo from "@react-native-community/netinfo";

export async function onMobileData(): Promise<boolean> {
  try {
    const state = await NetInfo.fetch();
    return state.type === "cellular" || state.details?.isConnectionExpensive === true;
  } catch {
    return false;
  }
}
