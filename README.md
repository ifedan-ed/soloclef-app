# Soloclef phone app

The source of the Soloclef app for iPhone and Android (where it is called
Quillcite): research notebooks
where you ask your sources and get answers with citations, built with Expo
and React Native. The app is in `soloclef_mobile/`. The server it talks to
is [Soloclef Notes](https://github.com/ifedan-ed/soloclef-notes).

## Running

```sh
cd soloclef_mobile
npm ci
npx expo run:ios        # or: npx expo run:android
```

[soloclef_mobile/README.md](soloclef_mobile/README.md) says more: the layout, the server the
app talks to, and the checks that work in this copy.

## Store builds

The workflow "Phone apps" (`.github/workflows/phone-apps.yml`) builds the
app for iPhone, Android or both, signs it with the store keys kept in the
repository's secrets and uploads it to TestFlight or a Google Play track. It
runs only when started by hand. The steps are in
`soloclef_mobile/fastlane/Fastfile`. Each uploaded build is recorded as a
release of this repository.

This repository is a copy made from the app's own repository, where it is
developed. Changes are not taken here. To report a problem with the
app, open an issue here.
