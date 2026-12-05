# Soloclef, the phone app

The native iPhone and Android app for Soloclef, notebook-first like the
website: a notebook has its sources, one chat and a Studio of generated
outputs. Expo SDK 57, React Native 0.86.3, React 19.2.3, expo-router with
typed routes and the JS tabs, the New Architecture, Hermes and the React
Compiler.

| | |
|---|---|
| Name, scheme | Soloclef, `soloclef://` |
| iOS bundle ID, Android package | `com.danvics.soloclef` |
| Server | the default server (`src/lib/api/server.ts`), or any Soloclef server chosen with Change server on the sign-in screen and under More ([docs/auth.md](docs/auth.md#the-server)) |
| API | `openapi.json`: the types and the run-time contracts every answer is checked against are generated from it |
| Answers checked, the saved cache, layouts that degrade | [`docs/data.md`](docs/data.md) |
| Every web feature, its screen, its state | [`docs/coverage.md`](docs/coverage.md) |
| Limits and timers | [`docs/limits.md`](docs/limits.md) |
| Live data (the change stream, or polling), the chat's turns | [`docs/live.md`](docs/live.md) |
| Sign-in and sign-out | [`docs/auth.md`](docs/auth.md) |
| The notebook chat: the engine and the screen | [`docs/chat.md`](docs/chat.md) |
| Answers drawn natively (Markdown, maths, code, diagrams), the conversation list | [`docs/rendering.md`](docs/rendering.md) |
| Open p. N: the PDF page and the app's PDF module | [`docs/pdf.md`](docs/pdf.md) |
| Studio: the pane, Generate, every viewer, Keep offline, Share publicly | [`docs/studio.md`](docs/studio.md) |
| Notes and memory | [`docs/notes.md`](docs/notes.md) |
| The Automations tab | [`docs/automations.md`](docs/automations.md) |
| Push notifications | [`docs/push.md`](docs/push.md) |
| Settings, connectors, admin pages | [`docs/settings.md`](docs/settings.md) |
| Builds and updates | [`RELEASING.md`](RELEASING.md): ask the owner before any build |
| App Store and Google Play: pictures, preview, privacy answers, what review needs | [`docs/store.md`](docs/store.md) |

## Commands

```sh
npm ci                      # a real install (no symlinked node_modules)
npm run typecheck           # typed routes (expo customize) + tsc
npm run lint                # expo lint
npm test                    # jest (jest-expo): units, the API contract, the comparisons with the website (tests/web/)
npm run test:scripts        # node --test: the release scripts' own tests (tests/*.test.cjs)
npm run check               # typecheck, lint, jest (the website's packages required: WEB_COMPARE_REQUIRED=1) and test:scripts: run it before calling a change done
npm run e2e                 # the browser build + Playwright at 393 × 852 (once: npx playwright install chromium)
SHOTS_DIR=/some/dir npx playwright test -c e2e shots        # screenshots (each area's *-shots spec; SHOTS_DARK=1 or SHOTS_SCHEME=dark for dark)
SHOTS_DIR=/some/dir npx playwright test -c e2e tour-shots   # every main screen: phone and iPad, light and dark
npm run sync:web            # copy the website's agent snippets and docs again (tests/web-sync.test.ts says when)
npm run bench:render -- --hermes <dir>   # the renderer timed in Node and Hermes (docs/rendering.md)
BENCH=1 npx playwright test -c e2e bench # streaming and scrolling measured in the browser build
npx expo start              # a dev server (needs a development build for the native modules)
scripts/publish-update.sh --project soloclefgo --key <key> --platform all --message "what changed" [--dry-run]   # over-the-air update to builds from 1.2.2 on, from Soloclef's own server, signed (RELEASING.md)
npm run update:safe -- --dry-run --message "what changed"   # over-the-air update to the builds up to 1.2.1, which ask Expo (RELEASING.md; EXPO_TOKEN set)
npm run update:safe -- --message "what changed"             # publish those on Expo's machines
../tools/public-app-mirror/public-mirror.sh [--push]        # the public copy the store builds are made from (github.com/ifedan-ed/soloclef-app)
```

Store builds are made with fastlane on GitHub's runners from a public copy
of the app's code alone (github.com/ifedan-ed/soloclef-app), started by
ops-ansible's `apps.yml -e apps=soloclef -e kind=store`, uploaded to
TestFlight and Google Play and each recorded there so `update:safe` targets
it like an EAS build (RELEASING.md, "Store builds on GitHub").

`npm run api:types` regenerates `src/lib/api/openapi.d.ts` and the run-time
contracts (`src/lib/api/contracts.gen.ts`, docs/data.md) from
`openapi.json`. Run `npm run e2e` when a screen changed. Builds keep big
caches out of `/tmp` (a RAM disk): set `TMPDIR` to a folder on disk for
`npm run e2e:build`.

## What is built

### The frame

- Navigation: bottom tabs Notebooks, Notes, Automations, Inbox and More
  (`expo-router/js-tabs`; the tab bar hides with the keyboard). A notebook:
  Back, emoji and name, "8 of 10 sources on", the … menu, the working strip,
  the Sources | Chat | Studio switch (Chat first, Sources for an empty
  notebook); docked sources from 768 pt and three columns from 1024 pt. A
  cold start reopens the last notebook used within 12 hours.
- Error reports (`src/lib/errors/errorReports.ts`, `errorEvent.ts`): while
  the server says it takes them (`GET /api/v1/errors`, `app: true`), a
  screen's error, an error nothing caught and an unhandled promise rejection
  go to the server's relay (`POST /api/v1/errors/app`), which forwards them
  to its collector. A report holds the error's class, its stack frames, the
  route's pattern, the app version and the phone's system; never the message
  or anything about the person. An error that ends the app is sent at the
  next start. JavaScript only: no crash-reporting SDK or native module.
  Limits: `docs/limits.md`, "Error reports".
- Every request carries `X-Soloclef-Client: app`
  (`src/lib/api/clientHeader.ts`), the header the error relay takes the
  app's reports by.
- Sheets, one at a time (`src/ui/sheets/`, `src/features/sheets/catalog.ts`):
  a queue that shows one sheet, runs a choice only after the sheet has gone,
  keeps a second step as a page of the same sheet, and opens pickers, share
  sheets, the browser and the sign-in sheet only when no sheet shows.
  Confirmations are sheets, never system alerts.
- Design system (`src/ui/`): the website's palette in light and dark
  (AA-tested on every surface, `tests/theme-contrast.test.ts`), system type
  with Dynamic Type to 200%, a 4-pt grid, 44-pt targets, spinners after
  250 ms, haptics, lucide icons, toasts; one wide-screen rule
  (`src/ui/layout/useWide.ts`: a 720 pt column from 768 pt).
- API client (`src/lib/api/client.ts`): the refresh token alone in
  SecureStore, the access token in memory, one shared refresh; a 401 is
  refreshed and sent once more, and only a 400 or 401 from the refresh signs
  out. Calls are typed from `openapi.json` (`src/lib/api/typed.ts`): a path
  or method the server lacks fails `tsc`. Every answer is also checked at run
  time against the same document; one the app can't read is an error on its
  screen, reported once, never a crash. A value the app does not know yet (a
  new notification type or status) is drawn plainly and reported
  ([docs/data.md](docs/data.md)). Retry-After is read as delta-seconds or an
  HTTP-date and nothing else (`src/lib/api/retryAfter.ts`).
- The server ([docs/auth.md](docs/auth.md#the-server)): the default server,
  or another Soloclef server chosen with Change server (the address checked
  first: reachable, a Soloclef server, https only); every call, link and file
  follows the choice, and changing it signs out of the old server and clears
  everything kept from it first. Only the default server's links open in the
  app (universal links are native config); other servers' open in the
  browser.
- Sign-in and sign-out ([docs/auth.md](docs/auth.md)): the server's own ways
  in, as it reports them (`GET /api/v1/sign-in-options`): its single sign-on
  (PKCE, a private sheet on iPhone, a Custom Tab on Android) with Use a
  different account, and the password form under Other ways to sign in; the
  Sign-out sheet (this phone; the single sign-on too on Android; everywhere),
  landing on "You have signed out."
- Live data and offline ([docs/live.md](docs/live.md)): one change stream
  (`GET /api/v1/events`) says what changed and the phone reads it again, or
  polling at the website's rates while the stream is not connected. A turn
  running in a notebook's chat hints the chat's engine and its saved progress
  feeds it (`src/lib/chat/liveProgress.ts`), so a turn started on the website
  shows on the phone with its step and Stop. The query cache is kept 7 days
  (only keys with a contract, each checked again when it is restored:
  [docs/data.md](docs/data.md)), with each notebook's last 100 chat messages
  (`src/features/chat/keptChat.ts`); changes that can wait go through the
  outbox (note edits, switches, pins, marks, study progress) and nothing paid
  is ever queued.
- Shared with the PedsHub apps: KeyboardRoom (React Native's
  KeyboardAvoidingView), the outbox, busy flags, over-the-air update timing,
  online state, `modules/no-backup`, `fingerprint.config.js`, the e2e sign-in
  route, the Playwright set-up.

### Notebooks

`src/features/notebooks/`:

- The home: Search, Featured first (Pin is each person's own), All or Recent
  (the 12 most recent), grid or list, pull to refresh, a "Working" badge. A
  card's … (or a long press): Rename, Pin / Remove from featured, Copy,
  Delete.
- New notebook (+) opens untitled and names itself from its first source or
  question.
- Search: names filter at once, offline too; "Found inside notebooks" from 2
  characters and 300 ms, the matches marked; a passage opens its source's
  guide or its note.
- The header and the … menu: Configure chat, Customize (name and emoji),
  Copy, Pin, New notebook, Delete chat history.
- A notebook that is gone (404, 403) says so with Back to notebooks; one that
  could not be read says so with Retry.
- The working strip on every pane: an answer being written with its step,
  its clock and Stop; a Studio output's phase and percentage. Studio's mini
  player sits under it while an audio overview plays.

### The notebook chat

`src/features/chat/`: [docs/chat.md](docs/chat.md).

- The conversation (FlashList): opens at the end, never follows a growing
  answer (Jump to latest); steps with the running clock and "Worked for",
  reasoning, cards; answers as native Markdown with citation chips, tables,
  code, maths and server-drawn Mermaid. Stop, a 409, a dropped stream, a
  turn started elsewhere: the engine rejoins, and never sends a paid turn
  twice.
- The box: @ the notebook's sources, / saved prompts, Tools (one for the
  next message), Model, + (Photos and Camera at 1600 px JPEG 80%, Upload as
  a source, Manage tools, MCP connectors), Instructions applied, the draft
  kept.
- An answer: Copy (plain text, citations as [n], its sources listed at the
  end, as the website copies it), Select text, Download as PDF (made by the
  server, offered to the share sheet), Save to note, Regenerate, Details,
  follow-ups; Copy, Select text and Edit on a question. Suggested questions
  on an empty chat.
- Selecting text: a long press on an answer's, a note's or a document's
  words selects part of them with the phone's own handles, Copy, Look Up
  and Share, block by block (on both phones the app's own native text
  view, `modules/rich-text` through `src/ui/ReadingText.tsx`, shared with
  the other apps and kept identical to their copies:
  `tests/rich-text-checksum.test.ts` fails when this copy no longer matches
  the hash in its `CHECKSUM`). A paragraph with formulas is one text: its formulas are
  pictures in the line, selected with the words, and Copy gives each as
  Unicode or its TeX in dollars. Select text opens the whole message as one
  read-only text, for choosing any part of it with the selection handles
  and the system's Copy and Share.
- Citations: the passage with its neighbours, the source's guide, and Open
  p. N: the original at the page with the passage marked, in the app's PDF
  module (`modules/pdf-view`: PDFKit, PdfRenderer; [docs/pdf.md](docs/pdf.md)).
- Approvals and questions: Drive create and trash, MCP tools (Approve,
  Always allow, Reject, editable inputs), a change to a Nextcloud contact,
  event or note (each field as it is and as it will be, a note's text as a
  diff, a repeating event's "this occurrence only" or "every occurrence" and
  how it repeats; Approve once the change is shown, or Reject), a bundle's
  pager; questions one at a time.
- Tool cards: a figure the chat drew (the server's light or dark SVG), a
  saved document, a video being made, memory, a sandbox run, Drive results,
  the web pages the chat read (each opens; a page not read says why), an
  email it drafted (the stored draft, Edit, Send or Discard), the papers and
  pages the chat added to the notebook's sources, and what it found or
  changed in Nextcloud contacts, calendars and notes (a list with times,
  folded when long; a change made with Open).
- Push: the app's one ask to send notifications comes after this phone's
  first streamed answer (or first Generate), once no sheet shows.

### Sources and research

`src/features/sources/`:

- The pane: Add sources, Search the web, the uploads on their way, the count
  and Select all, a row per source with its state, its … menu and switch.
- A source's menu: Source guide, Open document, Refresh from Nextcloud,
  Remove.
- Add sources: Upload files, Photos, Take a photo, Folder; one file per
  request through the phone's background transfer, up to 500 MB, with
  progress, Cancel and Retry, kept across restarts, asking first over 100 MB
  on mobile data. Your documents (a folder tree), Google Drive (through the
  browser hand-off), Nextcloud (browse, search, a preview before a folder
  import), Paste a link.
- Research: the query streamed across the web and the academic sources,
  Fast or Deep, up to 4 at once with each one's progress, up to 50 imports,
  Read a web page.
- A document: Reading, Source and Original (an image inline, a PDF on the
  PDF page, anything else Download and open in…), Versions with Restore.

### Studio

`src/features/studio/`: [docs/studio.md](docs/studio.md).

- The pane: the tiles, the notebook's outputs and notes in one list, newest
  first, Add note, and an output's menu: Try again, Rename, Delete, Share
  publicly, Keep offline, Made with (the model that made it).
- Generate: every kind with the website's options, defaults, pictures,
  report templates, language, sources and ideas; never queued offline.
- Every output's page: the audio overview in one app-wide player
  (background, lock screen, speed, skips, the transcript following), video
  (full screen, picture-in-picture), the report with its contents (hold a
  paragraph to Explain), the interactive report in a sandboxed WebView,
  slides and the data table, the mind map (pan, pinch, PNG or SVG, a list
  view), flashcards and the quiz, the infographic; View prompt and sources,
  Explain into the chat.
- Offline: the 500 MB file cache, Keep offline outside it, More → Offline and
  storage; all wiped at sign-out.
- Backups: nothing of the account leaves the phone. Android backs up nothing
  of the app (`plugins/withNoAccountBackup.js`); on iOS the saved cache is in
  AsyncStorage (left out of iCloud by default), the file cache in the cache
  folder, and Keep offline's folder is excluded with `modules/no-backup`.
  docs/limits.md, "Cache and offline".

### Notes and memory

`src/features/notes/`, `src/features/memory/`: [docs/notes.md](docs/notes.md).

- The Notes tab: every note grouped as the website groups them, Search
  notes, + New note, offline from the saved cache.
- A note: Markdown with a toolbar on the keyboard and Preview; a notebook
  note saves itself 2 s after the last edit through the outbox; offline it
  waits, an edit made elsewhere meanwhile is held back (Keep mine / Use the
  other version), a refused save keeps its text (More → Not saved). Open in
  notebook, Copy to a notebook, Convert to source, Add to a notebook, Delete.
- Memory: More → Memory, with the server's limits, Save, Copy and Reset.
- Mermaid is drawn by the server and shown as SVG in a note and an answer
  alike; its code, with the reason, when it can't be.

### Automations

`src/features/automations/`: [docs/automations.md](docs/automations.md).
The tab (Active, Paused, Archived; + in a chat or by hand), an automation
(its definition in words, triggers with their switch, recent runs, Cancel),
a run (outcome, output, each step's result, files, inputs), triggers, the
stepped builder (Basics → Tasks with @mentions → Schedule with the cron read
back and its next runs → Models → Settings → Summary) and Edit as JSON;
Archive and Restore.

Ask for an automation in a notebook's chat and the assistant drafts it on a
card. Change any field on the card, then Create or Discard; nothing is saved
until Create. Schedules use the phone's time zone.

### Inbox and push

`src/features/inbox/`, `src/lib/push/`: [docs/push.md](docs/push.md). All
and Unread with counts, Mark read and Mark all read through the outbox,
Delete and Clear all, a tap opening what an item is about, the badge on the
tab and the icon. Push: straight from the server to Apple (iPhone) or
Google's FCM (Android), no push relay; this phone registered on each start,
removed at sign-out; a tap follows an allow-listed route; a toast in the
foreground; More → Notifications, one switch per kind from the server.
Android builds carry Firebase's `google-services.json` from the EAS file
variable `GOOGLE_SERVICES_JSON` (`app.config.ts`).

### Settings, connectors, admin

`src/features/settings/`: [docs/settings.md](docs/settings.md). Connectors
(Google Drive and Microsoft mail through the browser hand-off, Nextcloud's
Login Flow, Mail: JMAP and IMAP mailboxes in one list, Exa, Tavily and Browserbase: the server's key or your own, MCP servers), Models, System instructions, Prompts,
Memory, the Activity log, Public links; Admin for the server's
administrators.

### More → You, Help

`src/features/account/`, `apiAccess/`, `agent/`, `help/`, `appLock/`:
Profile (Delete account by typing DELETE), Appearance (theme, the language
the server words things in, chat timestamps), Notifications, API access (a
key with all access, or read only / read and write limited to chosen tool
groups, with an optional expiry; each key's access in the list; a new key
shown once with screen capture blocked), Connect your agent (one
tap makes a key, turning API access on when it is off, and every agent's
config carries it),
Signed-in devices, Offline and storage, App lock (off by default); Help (the
website's docs drawn natively) and Report an issue (the app's version, phone
and last error id, never a message; mailed only to the address the chosen
server publishes); Privacy (the app's own policy) and This server's privacy
policy. Nothing in the app buys anything or points at a way to pay
(`tests/no-steering.test.ts`).

### Public links

`src/features/public/`, signed in or not: a shared Studio output as its
owner sees it ("Studio › Kind", its title, then the owner's own viewer for
its kind, `features/public/SharedArtifact.tsx`). An expired, revoked or
failing link says so. The reads carry no session, cookie or referrer
(`features/studio/studioAccess.tsx`).

## How it is tested

- Unit (jest, `tests/`). Each area's logic, the API client and session
  rules, the OpenAPI contract (every route the app calls is in
  `openapi.json` with that method), the sheet queue and sign-out order,
  PKCE, AA contrast, every route's ErrorBoundary, the answer checks and the
  saved cache's restore, `docs/limits.md` against the code.
- Comparisons with the website. The `web` jest project (`tests/web/`, where
  `@/` is the website's) and the `*-web` tests run the website's own files
  (soloclef_web) against the app's copies: the chat's rules and golden
  streams, the turn watcher, Studio's options, words and mind map, the
  notebooks', sources', automations' and public links' rules, the docs and
  agent snippets (`tests/web-sync.test.ts`). The website is the checkout
  `SOLOCLEF_WEB` names, else `soloclef_web` beside this folder
  (`tests/helpers/webDir.js`). Three run the website's npm packages too: the
  mind map's tree (`tests/web/mindmap.test.ts`, markmap-lib), the
  automations' relative dates (`tests/automations-web.test.ts`, date-fns)
  and the data table's workbook (`tests/web/workbook.test.ts`, exceljs),
  found where `WEB_NODE_MODULES` says, else in the website's own
  `node_modules` (`pnpm install` there). With no website, `npm test` leaves
  these out and says so; `npm run check` sets `WEB_COMPARE_REQUIRED=1` and
  stops instead.

  ```sh
  SOLOCLEF_WEB=/path/to/soloclef_web npm test
  ```
- Browser (Playwright, `e2e/`). The browser build at 393 × 852 with an
  iPhone's safe area, every server call answered by `e2e/fixtures.js` (an
  unanswered call or a console error fails the test). The stand-in server
  is held to `openapi.json` (`e2e/contract.js`): it answers only routes the
  API serves, a call to any other route fails the test, and every JSON
  answer is checked as the app checks it. Every screen, light
  and dark, phone and iPad, with the screenshots (`*-shots` specs and
  `SHOTS_DIR`).
- Against a Go stack, opt-in. `GO_STACK_URL=… npx jest tests/contracts.integration.test.ts`
  reads every GET from a test stack (never the live site) and checks it as
  the app does; `tests/go-stack.integration.test.ts` drives the app's flows
  there through the checked calls (docs/data.md).
- Device (Maestro, `.maestro/`, EAS workflows in `.eas/workflows/`): the
  flows that need a phone (sign-in, the keyboard, the chat in the background
  and across a network drop, Stop from elsewhere, the notes editor,
  automations, the push deep link, Studio's background audio, the render
  bench, the store pictures). A flow that needs a session takes a refresh
  token for the test account in a file (`scripts/e2e.sh`), made with
  `scripts/test-session-go.sh`, which also seeds what the flows open and
  removes it after (RELEASING.md, "Device tests on EAS").

  ```sh
  export SOLOCLEF_URL=https://your.server SOLOCLEF_TEST_EMAIL=test-account@example.com \
    SOLOCLEF_TEST_PASSWORD_FILE=/path/to/password
  scripts/test-session-go.sh seed          # notebooks, sources and notes (free)
  scripts/test-session-go.sh seed-studio   # a quiz and a data table, and their Inbox rows (paid)
  scripts/test-session-go.sh session "$T"  # one session per device check
  scripts/test-session-go.sh end "$T"; scripts/test-session-go.sh clean
  ```

## Not built yet

What the website does that the app does not, or does only in part
(docs/coverage.md has each with its state):

- The app's own words in the website's other languages. The language chosen
  (More → Appearance) is sent to the server, so what the server words comes
  in it; every screen's own words are English.
- A note document's source citations (a note the assistant wrote as a file
  belongs to no notebook): its web-page and run citations open, its source
  chips stay as they are.
- The data table's row numbers kept in view while the grid scrolls
  sideways: they scroll with it.

On purpose, not to be built: Apple or Google payments, any price of a plan
or pack, connecting or configuring a model provider, billing edits.

## Layout

```
src/app/            routes (expo-router); every file exports ErrorBoundary
src/features/       account, agent, apiAccess, appLock, auth, automations, chat, dev, help, inbox, mailDrafts,
                    memory, more, notebooks, notes, pdf, prompts, public, savedCache, server, settings, sheets,
                    sources, studio, sync (Not saved)
src/lib/            api, live (the change stream), chat (the engine), render (Markdown, maths, code, Mermaid),
                    studio, files (downloads, the cache, Keep offline), uploads, push, outbox, storage,
                    net, busy, updates, clock, errors, i18n, format, agent, account, pdf, share
src/ui/             the design system: theme, Text, Button, Field, Card, sheets, KeyboardRoom, markdown…
modules/            no-backup (iOS backups), pdf-view (PDFKit, PdfRenderer, a browser stand-in)
tests/              jest; tests/web/ the comparisons with the website; tests/fixtures/ the golden streams, notes, answers
e2e/                Playwright on the browser build (fixtures.js and data.js: the stubbed server)
.maestro/           device flows (EAS)
.eas/workflows/     EAS workflows
scripts/            the API types and contracts, the web sync, the store demo, updates, the bench
tools/enriched-eval the rich-text evaluation (its own npm project; not built into the app)
docs/               coverage, limits, live, auth, chat, rendering, pdf, studio, notes, automations, push, settings, store, data
openapi.json        the server's API as the app reads it
```
