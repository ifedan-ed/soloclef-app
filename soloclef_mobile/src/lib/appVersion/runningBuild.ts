// Which JavaScript is running: the over-the-air update's id, or, with none
// applied, the installed build's own bundle ("embedded <version>"). The saved
// cache stamps it on each write (lib/storage/cacheStorage.ts) so that data
// shaped by the app's own code, not by the server (the kept chat: lib/cache/
// savedContract.ts `thisBuildOnly`), is drawn again only by the code that
// shaped it. Everything else in the saved cache is checked by its contract
// instead, and outlives updates.
import * as Updates from "expo-updates";

import { installedVersion } from "./installedVersion";

export function runningBuild(): string {
  const id = Updates.updateId;
  return typeof id === "string" && id ? id : `embedded ${installedVersion() ?? "unknown"}`;
}
