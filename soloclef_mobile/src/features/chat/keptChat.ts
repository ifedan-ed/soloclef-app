// A notebook's chat kept on the phone (plan §3.3, "Saved on the phone for 7
// days: … the last 100 chat messages"), so a notebook already opened shows
// its chat offline, and at once before the server's copy comes. The copy is
// a query of the saved cache (the persister writes it, 7 days, wiped at
// sign-out with the rest), written whenever the chat settles; never while a
// turn runs (the server saves answers itself). Pictures sent with a question
// are left out of it (they can be large); their text stays.
import type { ChatMessage } from "../../lib/chat/parts";

/** How many of a chat's last messages are kept: 100. docs/limits.md, "Cache and offline". */
export const KEPT_CHAT_MESSAGES = 100;

/** What is kept of a chat: its last saved messages (the server's, not this phone's placeholders), pictures left out. */
export function keptMessages(messages: readonly ChatMessage[]): ChatMessage[] {
  return messages
    .filter((m) => m.dbId !== undefined && !m.id.startsWith("local-"))
    .slice(-KEPT_CHAT_MESSAGES)
    .map((m) => (m.parts.some((p) => p.type === "image") ? { ...m, parts: m.parts.filter((p) => p.type !== "image") } : m));
}
