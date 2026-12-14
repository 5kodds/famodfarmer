# Mobile apps (Android and iOS)

The apps wrap the same React web app with [Capacitor](https://capacitorjs.com). Plan and decisions: "FamodFarmer mobile apps plan" (project docs).

- App ID: `com.goldenlereve.famodfarmer` (permanent once in a store).
- `npm run build:app` builds the web app with `CAPACITOR=1` (no service worker inside the app) and copies it into `android/` and `ios/`.
- Capacitor's CLI needs Node 24 or newer.
- Android: minimum Android 8.0 (API 26). `npm run android` opens Android Studio.
- iOS: needs a Mac with Xcode. Signing and TestFlight wait for the Apple developer account.
- Icons and the static splash come from `assets/` (made from `public/app-icon.svg`): `npx @capacitor/assets generate` rebuilds them.

## Test builds

The **Mobile apps** workflow runs on every pull request and on `main`:

- **android** builds a debug APK. Open the workflow run on GitHub, download `famodfarmer-android-test`, unzip it and install `app-debug.apk` on an Android phone (allow installs from your browser or files app when asked).
- **ios** checks the app compiles for the iPhone simulator. It produces nothing to install.

## Not done yet (later stages of the plan)

- Animated intro after the splash (design waiting for approval).
- In-app deactivate and delete account (store requirement), help and support, vet cases.
- Offline logs move from browser storage to the phone's own storage.
- Push notifications for owners.
- Store signing, listings and the closed test.
