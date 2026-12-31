# Android app

Keepside for a freelancer and an accountant, in Arabic and English, on the same API as the web app and the iPhone app. Kotlin and Jetpack Compose, with no design library.

A build has no server address of its own, so it opens on **the sample**: invented people, companies and money, with the real ledger, arithmetic and offline reader of this repository running inside the app. Nothing is sent anywhere.

## Build it

You need Node 22.18, JDK 21 and the Android SDK 36.

```sh
npm ci && cd mobile/android
./gradlew :core:test :app:assembleDebug                                              # opens on the sample
./gradlew :app:assembleDebug -Pkeepside.server=http://10.0.2.2:8787                  # an emulator beside `npm start`
./gradlew :app:assembleDebug -Pkeepside.server=https://example.org                   # a server has to have https
```

Every run of the [Android workflow](../../.github/workflows/android.yml) keeps an APK that installs as it is (`keepside-debug-apk`), and pictures of the whole run on an emulator (`screens`).

## Where things are

| Part | What it holds |
|---|---|
| `core` | Plain Kotlin: models, requests, words, the outbox, one line on its way to the ledger, and `Desk`, which is what the app knows and does |
| `app` | The screens (`ui`), the encrypted files, the camera, and the web view that runs the sample |
| `node` | Takes the words and the sample from the TypeScript of this repository, and the phone's own words from the iPhone app, at build time |

- **The reader never saves a figure.** It copies lines. A person looks at each one, sees what it would do, and presses the button that saves it. That button is the only way in, and tests hold it there.
- Any field of an entry can be put right, starting from what it says now, and an entry can be removed with a reason. The old one stays in the list, struck out.
- When the server says that a payment looks like one that counts already, both are shown and the person says whether it is the same one. The payment stays on the screen until there is an answer that the server took.
- When a rate has to be typed, a published one is shown above the fields with its source and day. It fills them only on a press, and nothing is said when there is none. The sample has none.
- A blank stays a question. The app never offers a guess.
- Countries and their levels come from `GET /v1/countries`, their names from the phone, and the codes of the currencies from the table of the server at build time. The sample has three countries.
- Where no rules are known there is no tax figure. The app shows what was received, and never a zero in its place.
- Amounts are text from the server. The phone adds nothing up and holds no tax rate.
- A question to an accountant is sent once. It is not kept on the phone, and it does not wait for a connection.
- Notices of the dates start off. Android is asked for `POST_NOTIFICATIONS` when the person turns them on, and `RECEIVE_BOOT_COMPLETED` puts them back after a restart. The names and days of the duties are kept on the phone for that, not encrypted and without an amount.
- A photo is kept on the phone first, encrypted with a key that cannot leave it, until the server has it. Only pages wait there, never figures.
- The sample corrects and removes, and does not ask about the same payment.

## What it does not do

- No release build. That needs a signing key, and the store needs an account.
- No reminders by email. The notices of the dates are set by the phone itself.
- No one has tried the camera on a real phone, or the app with TalkBack.
