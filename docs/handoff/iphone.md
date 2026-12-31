# Handoff for the iPhone app

The code is in [mobile/ios/Ledger](../../mobile/ios/Ledger/README.md). That page says what is encrypted and why some things are as they are.

## State on 25 December 2026

GitHub builds the app on a Mac for every change, runs the tests of `LedgerCore`, and walks through the screens on a simulated iPhone in English and in Arabic. See `.github/workflows/phone.yml`. **It has not run on a real iPhone.** The camera, a locked phone and a lost connection are untried.

## The first hour on a Mac

```sh
brew install xcodegen
cd mobile/ios/Ledger/App
xcodegen generate
xcodebuild test -project Ledger.xcodeproj -scheme Ledger -configuration Debug \
  -destination 'platform=iOS Simulator,name=iPhone 16'
```

That is one Debug build with the tests. If the scheme has trouble with the tests of the package, build the app with `xcodebuild build` and the same options, and run `swift test` in `mobile/ios/Ledger`.

Then start the server in the repository's root with `npm ci && npm run db:local && npm run api`, open `App/Ledger.xcodeproj` and press Run. Do not turn code signing off for that: the Keychain refuses an app without it.

## What the screens look like

[Pictures of the running app](../design/screenshots/iphone), with the sample people. The screens follow look 1, as the web app does: one thing on a screen, three places at the bottom, one button.

| | | |
|---|---|---|
| <img src="../design/screenshots/iphone/en-02-home.jpg" alt="Home, with what to set aside" width="220"> | <img src="../design/screenshots/iphone/en-06-check-a-line.jpg" alt="One copied line, and the question whether it is right" width="220"> | <img src="../design/screenshots/iphone/ar-02-home.jpg" alt="Home, in Arabic" width="220"> |

## Where things are

### LedgerCore, no SwiftUI

| File | What it is for |
|---|---|
| `Model/Models.swift` | What the server sends and takes. Amounts are text |
| `Model/Currencies.swift` | The codes of the currencies, the same as the server's |
| `Model/Day.swift` | A date without a time, and times from the server |
| `API/Transport.swift` | HTTP. Tells "not sent" from "no answer came" |
| `API/AccountAPI.swift` | Sign-up, sign-in, recovery, invitation, renewal. No session needed |
| `API/LedgerAPI.swift` | Every other call, tied to one sign-in |
| `API/APIFailure.swift` | Refusals, and the sentence a screen shows for each |
| `Session/SessionVault.swift` | The one Keychain item, and a stand-in for tests |
| `Session/SessionKeeper.swift` | One renewal at a time. Signing out wins over it |
| `Outbox/Outbox.swift` | A waiting page, its key, and what a store must do |
| `Outbox/FileOutboxStore.swift` | Pages on disk, a folder for each account |
| `Outbox/OutboxSender.swift` | Sends them, and decides what a failure means |
| `Outbox/EncryptedOutboxStore.swift` | Optional, with GRDB and SQLCipher. Not in use |
| `Stores/AppModel.swift` | Who is signed in, and what the app shows because of it |
| `Stores/Workspace.swift` | Everything one signed-in person sees |
| `Stores/Loader.swift` | Loading, empty, error, offline and old values, for one thing and for a long list |
| `Stores/CaptureStore.swift` | The outbox as the screen sees it |
| `Stores/PageStore.swift` | One page and its reading |
| `Stores/LineEditor.swift` | Copied, confirmed, locked. A correction too, and the question about the same payment |
| `Text/Message.swift` | Every sentence in both languages |
| `Text/Wording.swift` | Amounts, dates, counts and names of countries in one language, and what is said beside a figure or in place of one |
| `Text/Typed.swift`, `Text/RuleNotes.swift` | What a person typed, tidied. Arabic for the notes of rule packs |
| `SubscriptionGate.swift` | A stub. Nothing uses it |

### LedgerUI, the screens

| File | Screens |
|---|---|
| `RootView.swift` | The whole app, the five tabs, and when to send waiting pages |
| `SignInViews.swift` | Welcome, sign up, the list of countries, sign in, recover, invitation, recovery code |
| `OverviewView.swift` | Overview |
| `DocumentsView.swift`, `Capture.swift` | Taking pages, the waiting ones, the ones on the server |
| `PageView.swift` | One page: picture, lines, how it was read |
| `LineView.swift` | A line, an entry by hand or a correction: fields, rate, confirm, the same payment, lock |
| `LedgerView.swift` | The ledger, one entry, removing it, an accountant's check |
| `SetAsideView.swift`, `DatesView.swift` | Set-aside with its bands, how it is counted, what it leaves out and where the rules come from. Dates with their sources |
| `AccountView.swift` | Account, CSV, password, invitation, sign out, close |
| `Theme.swift`, `Parts.swift` | Colours, buttons, the disclaimer, rows for loading and trouble |

`App/` holds the app target: `project.yml`, `LedgerApp.swift` and the camera sentence in both languages.

## When the server changes

`npm run phone:answers` in the repository's root saves what the server sends about the sample people into `Tests/LedgerCoreTests/Fixtures/sample-*.json`. `swift test` then reads every answer with the app's models. The server's own tests fail when these files are out of date.

## Check by hand

`npm run seed:demo` first gives you people to sign in as, with pages, questions and lines that wait.


On a simulator:

1. Sign up from a country without rules, such as Kuwait. Search for it in both languages. Home shows the income and no tax figure, and the way to give a percentage of your own. The recovery code shows once. Close the app on that screen and open it: the code is still there. Press "I have saved it", close and open: it is gone.
2. Switch the language. Everything turns, also the back button and the swipe to go back. Amounts keep their sign on the left and their code on the right.
3. Take a line from page to ledger, with a rate. "Confirm" shows what it would do, "Lock" does it, and the page says so when you go back.
4. Set the text to the largest accessibility size. Nothing is cut off, and pairs stand one above the other.
5. Walk every screen with VoiceOver. A copied value says that it is not checked yet.
6. Light and dark.

On a phone, once a server can be reached from it:

1. Turn on airplane mode, take a photo, close the app, turn the network on, open the app. The photo arrives once.
2. The same, and stop the server between the upload and its answer.
3. Lock the phone during an upload. Nothing is lost.
4. Refuse the camera, then try to take a photo.
5. Choose a HEIC photo, a PDF, a CSV and a file over 10 MB.
6. Copy the recovery code. It is gone from the clipboard after ten minutes and does not appear on a Mac nearby.
7. Delete the app and install it again. It starts signed out.

## Known gaps

- The walk on the simulated iPhone starts from people who have an account, so sign-up, the list of countries and the choice of system are only tested below the screens.
- Nothing is uploaded while the app is closed or the phone is locked.
- If the answer to a renewal is lost, the old token may already be dead and the person signs in again. Waiting pages are kept.
- Signing out without a connection ends the session on the phone. The server keeps it until it expires.
- After a check is saved the app shows it with its own clock until the list is loaded again.
- No screen shows the history of the workspace or the list of people. Both are on the web.
- An accountant cannot be removed from the phone.
- The names of files chosen from Files are sent as they are. The server refuses a name that does not match the content.
- The recovery code cannot be replaced from the phone. The web page can.
- No app icon.
