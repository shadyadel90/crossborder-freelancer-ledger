# OfflineCapture

**Not compiled and not run.** No Swift toolchain was available where this was written. The files were parsed for syntax only, with tree-sitter, which does not check types or concurrency rules. Its grammar has no support for the `#expect` macro, so the test file was not even checked that far. Open the package in Xcode 16 or later and run its tests before relying on any of it.

What is here:

- `TokenManager`: an actor that refreshes once however many callers are waiting.
- `Outbox`: receipts kept on the phone and sent when there is a connection. The key is the SHA-256 of the bytes, which the server also uses to refuse duplicates.
- `EncryptedOutboxStore`: the outbox on disk through GRDB and SQLCipher. It is left out of the build until GRDB is added in a build that includes SQLCipher. Follow GRDB's own instructions for that.
- `CaptureView`: a SwiftUI screen for choosing a photo and sending it.
- `SubscriptionGate`: **a stub**. There is no product, no price and no billing.
