// The calls the app makes, by what they are for. Paths, methods and
// answers are checked against openapi.json at compile time (lib/api/typed.ts).
import type { BodyOf, Schemas, Typed } from "./typed";

/**
 * The Inbox's one category: the server keeps only `status` and refuses any
 * other name (query strings are not typed from openapi.json, so it is named
 * here).
 */
export type InboxCategory = "status";

/** What the Inbox asks the server for (GET /api/v1/notifications). */
export type InboxPageQuery = {
  category: InboxCategory;
  filter?: "unread" | "errors";
  before_date?: string;
  limit?: number;
  offset?: number;
};

/**
 * This phone's push registration as the app sends it (lib/push/register.ts).
 * The server's DeviceRegistration requires `session_id` (its c0026); a session
 * from before the server named its sign-ins has none, and goes unbound as it
 * always did: such a server takes it, one that requires it refuses (422), and
 * the next start tries again.
 */
export type PushDevice = Omit<Schemas["DeviceRegistration"], "session_id"> & {
  session_id?: string | null;
  /**
   * The token's kind, which the server pushes it by: "apns", an iPhone's own device token, pushed
   * straight through Apple; "fcm", an Android phone's FCM registration token, pushed straight
   * through Google. Not in openapi.json.
   */
  kind: "apns" | "fcm";
  /** An APNs token's environment: "production" (App Store, TestFlight) or "sandbox" (development builds). */
  environment?: "production" | "sandbox";
  /**
   * The app's own version ("1.2.0"), which the server compares with the App Store's to push "Soloclef 1.2.0 is
   * out" to an iPhone on an older one; null from a build whose config carries none. Not in openapi.json either.
   */
  app_version?: string | null;
};

export function endpoints(backend: Typed) {
  // Everything is the account's (the server takes it from the session), so a
  // path names only the notebook, output or artifact it is about.
  const nb = (notebookId: number) => ({ notebook_id: notebookId });
  const out = (notebookId: number, outputId: number) => ({ ...nb(notebookId), output_id: outputId });
  const art = (artifactId: number) => ({ artifact_id: artifactId });
  return {
    me: () => backend.get("/users/me"),
    notebooks: () => backend.get("/api/v1/notebooks"),
    notebook: (notebookId: number) => backend.get("/api/v1/notebooks/{notebook_id}", nb(notebookId)),
    sources: (notebookId: number) => backend.get("/api/v1/notebooks/{notebook_id}/sources", nb(notebookId)),
    /** The notebook's chats, the latest first (one running conversation: the first is the chat). */
    notebookThreads: (notebookId: number) => backend.get("/api/v1/notebooks/{notebook_id}/threads", nb(notebookId)),
    /** A notebook without a chat gets its first (the web's NotebookChat does the same). */
    createNotebookThread: (notebookId: number) => backend.post("/api/v1/notebooks/{notebook_id}/threads", nb(notebookId)),

    // Studio (plan §2.5): the outputs, generating, the viewers' data.
    outputs: (notebookId: number) => backend.get("/api/v1/notebooks/{notebook_id}/studio/outputs", nb(notebookId)),
    generate: (notebookId: number, body: GenerateBody) => backend.post("/api/v1/notebooks/{notebook_id}/studio/generate", nb(notebookId), body),
    renameOutput: (notebookId: number, outputId: number, title: string) =>
      backend.patch("/api/v1/notebooks/{notebook_id}/studio/outputs/{output_id}", out(notebookId, outputId), { title }),
    deleteOutput: (notebookId: number, outputId: number) => backend.delete("/api/v1/notebooks/{notebook_id}/studio/outputs/{output_id}", out(notebookId, outputId)),
    /** The prompt and sources an output was made with ("View prompt and N sources"). */
    outputView: (notebookId: number, outputId: number) => backend.get("/api/v1/notebooks/{notebook_id}/studio/outputs/{output_id}/view", out(notebookId, outputId)),
    /** A report's reading view: its section suggestions and sources. */
    reportView: (notebookId: number, outputId: number) => backend.get("/api/v1/notebooks/{notebook_id}/studio/outputs/{output_id}/report-view", out(notebookId, outputId)),
    addReportSuggestion: (notebookId: number, outputId: number, suggestionId: string) =>
      backend.post("/api/v1/notebooks/{notebook_id}/studio/outputs/{output_id}/report-suggestions/{suggestion_id}/add", { ...out(notebookId, outputId), suggestion_id: suggestionId }),
    dismissReportSuggestion: (notebookId: number, outputId: number, suggestionId: string) =>
      backend.post("/api/v1/notebooks/{notebook_id}/studio/outputs/{output_id}/report-suggestions/{suggestion_id}/dismiss", { ...out(notebookId, outputId), suggestion_id: suggestionId }),
    /** Ideas for the focus box, from a pool the backend caches; `refresh` asks for a fresh pool. */
    suggestions: (notebookId: number, kind: string, query: { variant?: string; language?: string; refresh?: boolean }) =>
      backend.get("/api/v1/notebooks/{notebook_id}/studio/suggestions", nb(notebookId), { kind, variant: query.variant || undefined, language: query.language || undefined, refresh: query.refresh ? true : undefined }),
    shareOutput: (notebookId: number, outputId: number, expiresInDays: 7 | 30 | null) =>
      backend.post("/api/v1/notebooks/{notebook_id}/studio/outputs/{output_id}/public-link", out(notebookId, outputId), { expires_in_days: expiresInDays }),
    reportTemplates: () => backend.get("/api/v1/notebook-report-templates"),
    saveReportTemplate: (key: string, body: { title?: string | null; description?: string | null; prompt: string }) =>
      backend.put("/api/v1/notebook-report-templates/{template_key}", { template_key: key }, body),
    resetReportTemplate: (key: string) => backend.delete("/api/v1/notebook-report-templates/{template_key}", { template_key: key }),
    podcastLanguages: () => backend.get("/api/v1/podcasts/languages"),

    // Artifacts: what an output is made of, and the study state the server keeps.
    manifest: (artifactId: number) => backend.get("/api/v1/artifacts/{artifact_id}/manifest", art(artifactId)),
    mediaLinks: (files: { artifact_id: number; file_id: number }[]) => backend.post("/api/v1/artifacts/media-links", {}, { files }),
    flashcardProgress: (artifactId: number, body: { generation: number; card_index: number; mark: "good" | "again" | null }) =>
      backend.patch("/api/v1/artifacts/{artifact_id}/flashcard-progress", art(artifactId), body),
    flashcardOrder: (artifactId: number, body: { generation: number; order: number[] }) => backend.put("/api/v1/artifacts/{artifact_id}/flashcard-order", art(artifactId), body),
    resetFlashcards: (artifactId: number, generation: number) => backend.delete("/api/v1/artifacts/{artifact_id}/flashcard-progress", art(artifactId), { generation }),
    quizAnswer: (artifactId: number, body: { generation: number; question_index: number; selected_option_index: number }) =>
      backend.put("/api/v1/artifacts/{artifact_id}/quiz-answer", art(artifactId), body),
    quizSkip: (artifactId: number, body: { generation: number; question_index: number }) => backend.put("/api/v1/artifacts/{artifact_id}/quiz-skip", art(artifactId), body),
    quizRetake: (artifactId: number, body: { generation: number; mode: "all" | "missed" }) => backend.post("/api/v1/artifacts/{artifact_id}/quiz-retake", art(artifactId), body),
    /** The notebook's chats, the latest first; the notebook's chat is the first (the web's notebook-chat.tsx). */
    threads: (notebookId: number) =>
      backend.get("/api/v1/notebooks/{notebook_id}/threads", { notebook_id: notebookId }),
    /** Whether a turn runs in the thread now, whoever started it (custom/docs/chat-turns.md). */
    turnStatus: (threadId: number) => backend.get("/api/v1/threads/{thread_id}/turn-status", { thread_id: threadId }),
    /** The thread's messages, oldest first, `limit` from `skip` (the server's page is 100). */
    messages: (threadId: number, skip: number, limit: number) => backend.get("/api/v1/threads/{thread_id}/messages", { thread_id: threadId }, { skip, limit }),

    // The Inbox (features/inbox): the web's own endpoints, one page at a time.
    inboxPage: (query: InboxPageQuery) => backend.get("/api/v1/notifications", {}, query),
    /** The account's unread counts (the Unread tab's badge and the app icon's). */
    unreadCounts: () => backend.get("/api/v1/notifications/unread-counts-batch"),
    markRead: (notificationId: number) => backend.patch("/api/v1/notifications/{notification_id}/read", { notification_id: notificationId }),
    markAllRead: () => backend.patch("/api/v1/notifications/read-all", {}),
    /** One of this account's notifications; another account's is a 404. */
    deleteNotification: (notificationId: number) => backend.delete("/api/v1/notifications/{notification_id}", { notification_id: notificationId }),
    /** Everything the inbox holds; with `unread`, its unread ones. */
    clearNotifications: (query: { category: InboxCategory; filter?: "unread" }) => backend.delete("/api/v1/notifications", {}, query),

    // Push notifications (lib/push): this phone's token, and the per-kind switches kept on the server.
    registerPushDevice: (device: PushDevice) => backend.post("/api/v1/push/devices", {}, device as Schemas["DeviceRegistration"]),
    unregisterPushDevice: (token: string) => backend.delete("/api/v1/push/devices", {}, { token }),
    pushPreferences: () => backend.get("/api/v1/push/preferences"),
    setPushPreferences: (choices: Record<string, boolean>) => backend.put("/api/v1/push/preferences", {}, { choices }),

    // The Notebooks home and a notebook's … menu (features/notebooks): the
    // web's notebooks-api.ts, call for call.
    /** A new notebook, untitled: it names itself from its first source or question (autoTitle.ts). */
    createNotebook: (body: { title: string; icon?: string | null }) => backend.post("/api/v1/notebooks", {}, body),
    /** Rename, change the emoji, or configure the chat (goal, instructions, length). */
    updateNotebook: (notebookId: number, body: NotebookChanges) =>
      backend.patch("/api/v1/notebooks/{notebook_id}", { notebook_id: notebookId }, body),
    /** Removes the notebook, its source links and notes; the documents and chats stay. */
    deleteNotebook: (notebookId: number) =>
      backend.delete("/api/v1/notebooks/{notebook_id}", { notebook_id: notebookId }),
    /** A copy with the settings, source links and notes; chats and outputs stay behind. */
    copyNotebook: (notebookId: number, title: string) =>
      backend.post("/api/v1/notebooks/{notebook_id}/copy", { notebook_id: notebookId }, { title }),
    /** Pin to (PUT) or take off (DELETE) this person's own Featured row. */
    featureNotebook: (notebookId: number) =>
      backend.put("/api/v1/notebooks/{notebook_id}/feature", { notebook_id: notebookId }),
    unfeatureNotebook: (notebookId: number) =>
      backend.delete("/api/v1/notebooks/{notebook_id}/feature", { notebook_id: notebookId }),
    /** Deletes the chats this person started in the notebook; other people's stay. */
    deleteChatHistory: (notebookId: number) =>
      backend.delete("/api/v1/notebooks/{notebook_id}/threads", { notebook_id: notebookId }),
    /** "Found inside notebooks": passages in sources and notes that match `q` (the server's limits: features/notebooks/search/contentSearch.ts). */
    searchNotebooks: (q: string, limit?: number) => backend.get("/api/v1/notebooks/search", {}, { q, limit }),

    // ---- the chat (plan §2.3)
    /** Three questions drawn from the notebook's sources, for an empty chat (the web's NotebookWelcome). */
    chatSuggestions: (notebookId: number) =>
      backend.get("/api/v1/notebooks/{notebook_id}/studio/suggestions", { notebook_id: notebookId }, { kind: "chat" }),
    /** Three follow-up questions under the latest answer (the web's NotebookFollowups). */
    followups: (notebookId: number, answer: string) =>
      backend.post("/api/v1/notebooks/{notebook_id}/followups", { notebook_id: notebookId }, { answer }),
    /** The account's saved prompts (the / panel). */
    prompts: () => backend.get("/api/v1/prompts"),
    /** Every tool the agent has, for the + menu's Manage tools. */
    agentTools: () => backend.get("/api/v1/agent/tools"),
    /** Whether the account can chat at all (a model is set up). */
    llmSetupStatus: () => backend.get("/api/v1/users/me/llm-setup-status"),
    /**
     * The account's chat model, by the model proxy's own name, and the names
     * to choose from (internal/chat/models.go). A removed model is still the
     * choice, with `available` false, so the picker can say so.
     */
    chatModel: () => backend.get("/api/v1/users/me/chat-model"),
    /** null puts the account back on the server's default. A name the proxy doesn't offer is refused (422) with its sentence. */
    setChatModel: (model: string | null) => backend.put("/api/v1/users/me/chat-model", {}, { model }),
    modelConnections: () => backend.get("/api/v1/model-connections"),
    /** Which keyed tools (Exa, Tavily) the deployment has a key for. */
    researchSourcesStatus: (notebookId: number) =>
      backend.get("/api/v1/notebooks/{notebook_id}/research/sources", { notebook_id: notebookId }),
    /** A cited chunk with its neighbours (the citation sheet). */
    documentByChunk: (chunkId: number, chunkWindow: number) => backend.get("/api/v1/chunks/{chunk_id}/document", { chunk_id: chunkId }, { chunk_window: chunkWindow }),
    /** The documents an answer's cited passages are in, for the Sources list a copy ends with: at most CITED_PASSAGES_PER_REQUEST ids a call. */
    citedPassages: (chunkIds: readonly number[]) => backend.get("/api/v1/chunks/sources", {}, { ids: chunkIds.join(",") }),
    /** A source's guide (the citation sheet's Summary). */
    sourceGuide: (notebookId: number, sourceId: number) =>
      backend.get("/api/v1/notebooks/{notebook_id}/sources/{source_id}/guide", { notebook_id: notebookId, source_id: sourceId }),
    /** The original behind a document: its file (a PDF to open at the cited page), or text. */
    viewManifest: (documentId: number) =>
      backend.get("/api/v1/documents/{document_id}/view-manifest", { document_id: documentId }),
    /**
     * Save to note: an answer kept as a note, filed in the chat's notebook
     * and linked back to the answer (thread and message), so the answer knows
     * it was saved and the note opens its chat (internal/notes).
     */
    createNote: (body: Schemas["NoteCreate"]) => backend.post("/api/v1/notes", {}, body),
    /** A saved artifact's files (an image to show, a file to download). */
    artifactManifest: (artifactId: number) =>
      backend.get("/api/v1/artifacts/{artifact_id}/manifest", { artifact_id: artifactId }),
    /** A video being made by a tool call. */
    deliverableJob: (jobId: number) => backend.get("/api/v1/deliverable-jobs/{job_id}", { job_id: jobId }),
    /** The account's connectors (the + menu's Manage tools shows a connector's tools only where it is connected). Holds their config: never kept on the phone. */
    connectors: () => backend.get("/api/v1/search-source-connectors"),
    /** Whether the account's models may run automations (the create-automation card). */
    automationModelEligibility: () => backend.get("/api/v1/automations/model-eligibility"),
  };
}

/**
 * What PATCH /notebooks/{id} takes (the web's NotebookChanges). The goal and
 * the length are the notebook's own values as the server sent them: one
 * this build does not list goes back as it came (lib/api/openEnum.ts).
 */
export type NotebookChanges = {
  title?: string;
  icon?: string | null;
  chat_goal?: NonNullable<Schemas["NotebookRead"]["chat_goal"]>;
  chat_instructions?: string | null;
  response_length?: NonNullable<Schemas["NotebookRead"]["response_length"]>;
};

/** One of the backend's generate requests, as lib/studio/request.ts builds it: the backend's own union, one shape per kind. */
export type GenerateBody = BodyOf<"/api/v1/notebooks/{notebook_id}/studio/generate", "post">;

export type Endpoints = ReturnType<typeof endpoints>;
