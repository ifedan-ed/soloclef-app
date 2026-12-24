# Soloclef for iPhone and Android

The Soloclef app: notebooks of your own sources, a chat that answers from
them with citations, and a Studio that makes audio overviews, reports, mind
maps, flashcards and more. It also has your notes, automations and an inbox.

- iPhone: [App Store](https://apps.apple.com/app/id6821393434)
- Android: the app is called Quillcite. It is built from this code too, but
  is not on Google Play yet.

The two are the same app under two names, and both sign in to a Soloclef
server.

It is an Expo (SDK 57) and React Native project in TypeScript.

## The server

The app works with any [Soloclef Notes](https://github.com/ifedan-ed/soloclef-notes)
server reached over https. It starts with a default one
(`src/lib/api/server.ts`); Change server, on the sign-in screen and under
More, sets your own. `EXPO_PUBLIC_SERVER_URL` changes the default when the
app is built.

## Layout

| | |
|---|---|
| `src/app/` | the screens (Expo Router) |
| `src/features/` | each part's logic and views: `notebooks`, `chat`, `sources`, `studio`, `notes`, `automations` and others |
| `src/lib/` | the API client, live updates, offline data, files |
| `src/ui/` | the design system |
| `modules/`, `plugins/` | the app's own native code (the PDF page, [selectable text](modules/rich-text/README.md), backups) and its build settings |
| `openapi.json` | the server's API as the app reads it |
| `fastlane/` | the store build |

## Running

With Node 22, and Xcode or Android Studio for the native build:

```sh
npm ci
npx expo run:ios        # or: npx expo run:android
```

This builds the app for a simulator or emulator and starts it. Expo Go
cannot run all of it, because of the native modules. After the first build
`npm start` is enough.

## Checking

```sh
npm run typecheck
npm run lint
```

The tests are not in this copy, because many of them read the website's
code. The scripts in `package.json` for tests, benchmarks, generated API
types, copying from the website and updates do not work here.

## Store builds

GitHub Actions makes them with fastlane, started by hand: see the
[main README](../README.md#store-builds).
