# Keepside for iPhone

The app for people who are paid from abroad: take a page, check what was read from it, lock it into the ledger, see what to set aside. Arabic and English. iOS 17 and later, Swift 6. It talks to [the API](../../../docs/api.md) and nothing else.

Estimates only. NOT licensed tax, legal, or accounting advice. Verify every rule pack with a licensed accountant in your jurisdiction.

## What has been checked, and what has not

| Part | State |
|---|---|
| `LedgerCore`: models, calls, session, outbox, state behind the screens, wording | Builds and passes its tests with Swift 6 on Linux, on every push. See `.github/workflows/phone.yml` |
| `LedgerUI` and `App/`: every screen | Built on GitHub's Mac for every change, and walked through on a simulated iPhone in both languages, with the largest text and with Xcode's accessibility audit. **Never on a real iPhone** |
| Keychain, network watching | Used by that walk. A locked phone is untried |
| Camera, file protection | **Never run.** A simulated iPhone has neither |
| Notices of the dates (`PhoneBell`) | **Never seen on a phone.** What is set, and when, has tests in `LedgerCore` |
| `EncryptedOutboxStore` | **Never compiled**, and the app does not use it |
| Subscription | **A stub.** No product, no price, no StoreKit call, no screen |

The answers of the server that the tests use are real ones, about the sample people of `npm run seed:demo`, who live in three countries. `npm run phone:answers` saves them again. A test of the server compares them with what it sends today, so a change there that the app does not know stops the build.

## Open it on a Mac

You need Xcode 16 or later and [XcodeGen](https://github.com/yonaskolb/XcodeGen). The project file is made from `App/project.yml` and is not checked in.

```sh
brew install xcodegen
cd mobile/ios/Ledger/App
xcodegen generate

# One Debug build of the app and the core, then the tests, on a simulator.
xcodebuild test -project Ledger.xcodeproj -scheme Ledger -configuration Debug \
  -destination 'platform=iOS Simulator,name=iPhone 16'
```

Use a simulator name from `xcrun simctl list devices available`. To use the app, run `npm run db:local` and `npm run api` in the repository's root, then open `Ledger.xcodeproj` and press Run. The simulator reaches the server on the Mac at `http://127.0.0.1:8787`. The server listens only there, so a real phone cannot reach it without changes to the server.

The core alone needs no Xcode: `swift build && swift test` in this folder.

## What is encrypted, and what is not

| What | Where | Protection |
|---|---|---|
| The token, its end date, email, name and role, and a recovery code nobody has confirmed saving yet | Keychain | Encrypted by iOS. Readable while the phone is unlocked. Not in any backup |
| Pages that wait to be sent | Files in `Application Support/Outbox` | iOS complete file protection: encrypted with a key that needs the passcode, and unreadable while the phone is locked. **On a phone with no passcode this protects nothing.** Not in backups, so a lost phone loses unsent pages |
| Language, the switch for notices, and the ids and times of the notices that are set | UserDefaults | Not encrypted. No amount |
| Notices of the dates | Kept by iOS | The name of a duty and its date, on the locked screen too. No amount |
| Ledger, figures and pages from the server | Memory only | Nothing is written to disk, so they are not there without a connection |
| The picture iOS takes for the app switcher | Kept by iOS | Shows an empty cover, because the app covers its screens whenever it is not in front |
| A shared CSV file | Wherever it was sent | **Not encrypted.** The screen says so |

There is no extra encryption by the app itself. `EncryptedOutboxStore` keeps the outbox in a database encrypted with SQLCipher. It is skipped until GRDB is added in a build that includes SQLCipher.

The connection is as safe as the address: `http` works only in a debug build, for a server on the local network. A release starts only with an `https` address.

## Things that are on purpose

- **No arithmetic with money.** Amounts are text from the server. The app groups their digits and adds nothing. That is why income is a list of figures here and has no bars: a bar to scale means dividing amounts.
- **No figure is not zero.** The server knows every country and has rules for some. Where it has none it says `figure: false`, and the app shows what was received and why there is no tax figure.
- **Countries are codes.** The list comes from `GET /v1/countries` and the names from iOS. `Model/Currencies.swift` has the codes of the server's table, and a test compares the two.
- **A published rate is only offered.** It stands above the fields with its source and day, fills them on a press, and is confirmed like a typed one. Without one, or without a connection, nothing is said.
- **A page arrives once.** Its key is the SHA-256 of its bytes. It leaves the phone after the server says that it has it, and `DUPLICATE` says exactly that. Sending happens while the app is open. There is no upload in the background, because the files cannot be read while the phone is locked.
- **A photo from the library goes as it is** when it is a JPEG or PNG, so the same photo has the same key. The server takes out what the camera wrote into it, which can include a place, before it keeps the photo. HEIC becomes a JPEG without it.
- **Blue means copied and not checked.** It turns to ink when a person changes or confirms it. The words beside it say the same.
- **IBM Plex Sans Arabic**, as on the web page. It is inside the package, has the Latin letters too, and follows the reader's text size.
- **A correction starts from the entry.** It has the fields of any other line, sends only what is different, and asks for a rate again when the day or the currency is another one. An entry that should not be there is removed with a reason. Old and removed entries stay in the list, struck out.
- **Only a person says that two payments are one.** When the server answers `SAME_PAYMENT`, both are shown and nothing is saved before an answer. Entries never wait in the outbox, which holds pages only, so no answer is ever sent by itself.
- **A question to an accountant is sent once.** It is not kept on the phone and does not wait in the outbox.
- **Notices are set by the phone.** The switch starts off, and iOS is asked only when it is turned on. Signing out takes every notice away and turns it off.
- **Western digits in Arabic**, as on the web page.

What each file is for, and what to check by hand, is in [the handoff](../../../docs/handoff/iphone.md).
