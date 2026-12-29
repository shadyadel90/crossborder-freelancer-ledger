# Android app: where it stands

For whoever picks this up next. How it is built is in the [README](README.md) beside this file. Pull request: #54, on `feat/android-app`. It is not merged, and merging is the owner's decision.

## What works

- Every screen of the iPhone app that this app needs, in look 1, in English and Arabic, light and dark, with the sample and with a real server.
- Sign-up from every country the server lists, by name, with a search. Without a tax figure a screen shows the income and says why, and the owner can choose a system or give a percentage of their own.
- The reader never saves a figure. Tests hold it in `core`, in the sample and on the emulator.
- The [Android workflow](../../.github/workflows/android.yml) builds the APK, runs the tests, and runs whole stories on an emulator with the sample and with the real API.

## What is left

- Try the camera, the photo picker and the share sheet. They are built, and only a page made by a test has been sent.
- Walk through sign-up, the list of countries and the choice on the emulator. The stories there start from people who have an account, and the sample has three countries.
- See a notice of a date arrive, on an emulator or a phone: with the app closed, after a restart, and after a change of the time zone. `NoticePlan` in `core` decides and has tests, and `Notices.kt` in `app` has none.
- Walk through a whole question to an accountant on the emulator. The sample answers it with an invented one.
- Try it on a real phone, and with TalkBack.
- A release build. It needs a signing key and a Play Store account, which are the owner's.
- An address for a server. Until a build is given one, it opens on the sample.

## Build and test

```sh
npm ci
node --test "mobile/android/node/*.test.ts"
cd mobile/android && ./gradlew :core:test :app:assembleDebug :app:lintDebug
```

The stories on the phone are in `app/src/androidTest/kotlin/RunTest.kt`, and `run-on-phone.sh` starts them. When one stops, its message holds the words that were on the screen. The `screens` file of the run has the pictures.

## Good to know

- Change a word in the web app or the iPhone app, not here: the build takes them from there. Words that only Android has are in `node/build.ts`.
- A field that a newer server adds gets a default in `Models.kt`, so an older server still works. `figure` false means that `setAside` is not a figure.
- `core` and `app` are two modules, so a nullable field of `core` needs `!!` or a local copy in a screen after it was checked.
- `ui/Kit.kt` holds every colour, size and control. Screens are made of those parts only.
- The pictures in `docs/showcase/android` were drawn on a computer from the same screens. Nothing makes them again by itself.
