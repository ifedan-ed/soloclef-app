// Every link the phone opens the app with passes here first (expo-router's
// native intent; not a route). A notes.danvics.com link while another server
// is chosen goes to the in-app browser instead of its route
// (features/server/otherServerLinks.ts); every other link, and every link
// while notes.danvics.com is the server, goes on unchanged.
import { loadServerChoice, serverUrl } from "@/lib/api/server";
import { holdForBrowser, linkForAnotherServer } from "@/features/server/otherServerLinks";

export async function redirectSystemPath({ path, initial }: { path: string; initial: boolean }): Promise<string | null> {
  try {
    // At a cold start the kept choice may not be read yet.
    await loadServerChoice();
    const elsewhere = linkForAnotherServer(path, serverUrl());
    if (!elsewhere) return path;
    holdForBrowser(elsewhere);
    // Opened by the link: the app starts at its first page; already open: it stays where it is.
    return initial ? "/" : null;
  } catch {
    return path;
  }
}
