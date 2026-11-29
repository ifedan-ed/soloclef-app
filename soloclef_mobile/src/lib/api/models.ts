// The backend's shapes the app reads, by their names in openapi.json.
import type { Schemas } from "./typed";

export type User = Schemas["UserRead"];
export type Notebook = Schemas["NotebookRead"];
export type NotebookSource = Schemas["SourceRead"];
export type StudioOutput = Schemas["StudioOutputRead"];
export type NotebookThread = Schemas["NotebookThreadRead"];
export type ChatMessage = Schemas["NewChatMessageRead"];
export type TurnStatus = Schemas["TurnStatusResponse"];

// The Inbox.
export type InboxItem = Schemas["NotificationResponse"];
export type InboxPage = Schemas["NotificationListResponse"];
export type UnreadCounts = Schemas["BatchUnreadCountResponse"];

// Push notifications.
export type PushPreferences = Schemas["PreferencesOut"];
export type PushKindInfo = Schemas["KindOut"];
export type PushDeviceRegistration = Schemas["DeviceRegistration"];

// The Notebooks home's search (features/notebooks).
export type NotebookSearch = Schemas["NotebookSearchRead"];
export type SearchNotebookHit = Schemas["SearchNotebookHit"];
export type SearchPassage = Schemas["SearchPassage"];
