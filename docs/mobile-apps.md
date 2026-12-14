# Mobile apps (Android and iOS)

The apps wrap the same React web app with [Capacitor](https://capacitorjs.com). Plan and decisions: "FamodFarmer mobile apps plan" (project docs).

- App ID: `com.goldenlereve.famodfarmer` (permanent once in a store).
- `npm run build:app` builds the web app with `CAPACITOR=1` (no service worker inside the app) and copies it into `android/` and `ios/`.
- Capacitor's CLI needs Node 24 or newer.
- Android: minimum Android 8.0 (API 26). `npm run android` opens Android Studio.
- iOS: needs a Mac with Xcode. Signing and TestFlight wait for the Apple developer account.
- Icons come from `assets/` (made from `public/app-icon.svg`); the phone's own start screen is plain warm cream (`#f6efe0`). `npx @capacitor/assets generate` rebuilds them.

## Test builds

The **Mobile apps** workflow runs on every pull request and on `main`:

- **android** builds a debug APK. Open the workflow run on GitHub, download `famodfarmer-android-test`, unzip it and install `app-debug.apk` on an Android phone (allow installs from your browser or files app when asked).
- **ios** checks the app compiles for the iPhone simulator. It produces nothing to install.

## Not done yet (later stages of the plan)

- In-app deactivate and delete account (store requirement), help and support, vet cases.
- Offline logs move from browser storage to the phone's own storage.
- Push notifications for owners.
- Store signing, listings and the closed test.

## Brand intro (all platforms)

`src/components/Splash.tsx` plays over the app on the first open of each day, about 3 seconds, tap or any key to skip. The app loads underneath and is never blocked. Concept 04 ("A balanced agricultural ecosystem"):

1. 0–0.95 s: the official lockup (`src/assets/brand/famodfarmer-lockup.svg`, copied unchanged from Drive → Brand assets) fades and settles on warm cream with the sage brand shapes.
2. 0.9–2.35 s: the farm photo opens from the centre with a slow drift; gently curved lines draw from a glowing hub to four points (crops, poultry, fish, records), laid out as in the approved concept image; the photo settles into a deep-green band with "Every part of your farm, connected."
3. 2.1 s on: back to cream: "Your farm. One connected system.", "Record. Monitor. Understand. Grow.", and WhatsApp as one way in.
4. 3.2 s: fades into the app.

- Timing is CSS only (`.ff-splash` in `src/styles/app.css`); `src/lib/splash.ts` decides when it plays (`?splash` forces it, `?nosplash` turns it off).
- Phones set to reduce motion get the promise screen still, for 1.4 s.
- Brand tokens: `--ff-brand-*` in `app.css`, from new `cream`, `sage`, `sun` and `ink` primitives in `famodfarmer-theme.css`.
- **Farm photo (interim):** `public/splash/farm.webp`, aerial tea rows by Quang Nguyen Vinh on Pexels (photo 11669957, Pexels License: free to use, no attribution required), cropped to 356:496 with the path junction under the hub, slightly darkened so the lines read. Chosen by Olaseni on 14 Dec 2026 until a pilot-farm photo replaces it. Points and lines in `Splash.tsx` use the photo's own coordinates (356×496), so a new photo should put its focal point at about 52% across and 59% down. Wide screens show the photo in the middle with a blurred copy at the sides. If the photo fails to load, scene 2 falls back to a leaf-green gradient.
