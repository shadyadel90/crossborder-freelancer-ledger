import Foundation
import Testing
@testable import LedgerCore

/// The part of the server that matters here: it keeps one document for each set of bytes.
private actor Shelf {
    private(set) var documents: [Data] = []
    private(set) var calls = 0
    var losesNextReply = false
    var isOffline = false

    func set(losesNextReply: Bool = false, isOffline: Bool = false) { (self.losesNextReply, self.isOffline) = (losesNextReply, isOffline) }

    func take(_ bytes: Data) throws -> Delivery {
        calls += 1
        if isOffline { throw APIFailure.offline }
        let isNew = !documents.contains(bytes)
        if isNew { documents.append(bytes) }
        if losesNextReply {
            losesNextReply = false
            throw APIFailure.noReply
        }
        return Delivery(documentId: "d", alreadyThere: !isNew)
    }
}

private func folder() -> URL { FileManager.default.temporaryDirectory.appendingPathComponent("outbox-\(UUID().uuidString)") }
private let photo = Data([0xFF, 0xD8, 0xFF, 1, 2, 3])

@Suite struct OutboxTests {
    @Test func theKeyIsTheSHA256OfTheBytes() {
        // From FIPS 180-2, appendix B.1.
        #expect(OutboxItem.key(of: Data("abc".utf8)) == "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad")
    }

    @Test func aPhotoTakenOfflineArrivesOnceAlthoughAReplyIsLostAndTheAppRestarts() async throws {
        let root = folder(), shelf = Shelf()
        defer { try? FileManager.default.removeItem(at: root) }
        let first = FileOutboxStore(root: root, account: "a@example.test")
        try await first.add(photo, fileName: "page.jpg", at: start)

        await shelf.set(isOffline: true)
        await OutboxSender(store: first, now: { start }) { bytes, _ in try await shelf.take(bytes) }.send(everything: true)
        #expect(await shelf.documents.isEmpty)
        #expect(try await first.items().map(\.attempts) == [1])

        // The network is back and the server takes the photo, but its answer is lost.
        await shelf.set(losesNextReply: true)
        await OutboxSender(store: first, now: { start }) { bytes, _ in try await shelf.take(bytes) }.send(everything: true)
        #expect(try await first.items().count == 1)

        // A new start of the app reads the same folder.
        let second = FileOutboxStore(root: root, account: "a@example.test")
        #expect(try await second.bytes(for: OutboxItem.key(of: photo)) == photo)
        await OutboxSender(store: second, now: { start }) { bytes, _ in try await shelf.take(bytes) }.send(everything: true)
        #expect(await shelf.documents == [photo])
        #expect(await shelf.calls == 3)
        #expect(try await second.items().isEmpty)
    }

    @Test func aDuplicateFromTheServerIsADelivery() async throws {
        let server = FakeServer()
        await server.on("POST /v1/documents") { _ in HTTPResponse(status: 409, body: try fixture("refusal-duplicate")) }
        let delivery = try await signedIn(server).upload(photo, fileName: "إيصال 1.jpg")
        #expect(delivery == Delivery(documentId: "3cb0192d-99e0-4f35-a2c4-6c531a6779af", alreadyThere: true))
        let request = await server.requests.first
        #expect(request?.body == photo)
        #expect(request?.headers["X-File-Name"]?.removingPercentEncoding == "إيصال 1.jpg")
        #expect(request?.headers["X-File-Name"]?.allSatisfy(\.isASCII) == true)
        #expect(request?.headers["Content-Type"] == "application/octet-stream")
    }

    @Test func anotherConflictIsNotADelivery() async throws {
        let store = MemoryOutboxStore()
        await store.add(photo, fileName: "page.jpg", at: start)
        await OutboxSender(store: store, now: { start }) { _, _ in throw APIFailure.refused(Refusal(status: 409, code: "ALREADY_DONE")) }.send(everything: true)
        #expect(await store.items().count == 1)
    }

    @Test func aPageWhoseNotesWereNeverWrittenIsNotLost() async throws {
        let root = folder()
        defer { try? FileManager.default.removeItem(at: root) }
        let store = FileOutboxStore(root: root, account: "a@example.test")
        try await store.add(photo, fileName: "statement.jpg", at: start)
        let inside = try #require(try FileManager.default.contentsOfDirectory(at: root, includingPropertiesForKeys: nil).first)
        try FileManager.default.removeItem(at: inside.appendingPathComponent("\(OutboxItem.key(of: photo)).json"))
        let items = try await store.items()
        #expect(items.map(\.key) == [OutboxItem.key(of: photo)])
        #expect(items.first?.fileName == "page.jpg")
        #expect(items.first?.refusal == nil)
    }

    @Test func theSameBytesAreOnePage() async throws {
        let root = folder()
        defer { try? FileManager.default.removeItem(at: root) }
        let store = FileOutboxStore(root: root, account: "a@example.test")
        try await store.add(photo, fileName: "one.jpg", at: start)
        try await store.add(photo, fileName: "two.jpg", at: start + 5)
        #expect(try await store.items().map(\.fileName) == ["one.jpg"])
    }

    @Test func accountsDoNotShareAnOutbox() async throws {
        let root = folder()
        defer { try? FileManager.default.removeItem(at: root) }
        let one = FileOutboxStore(root: root, account: "One@example.test "), two = FileOutboxStore(root: root, account: "two@example.test")
        try await one.add(photo, fileName: "page.jpg", at: start)
        #expect(try await two.items().isEmpty)
        try await two.add(photo, fileName: "page.jpg", at: start)
        try await two.removeAll()
        #expect(try await FileOutboxStore(root: root, account: "one@example.test").items().count == 1)
    }

    @Test func aPageDeletedWhileItIsBeingSentStaysDeleted() async throws {
        let root = folder(), gate = Gate()
        defer { try? FileManager.default.removeItem(at: root) }
        let store = FileOutboxStore(root: root, account: "a@example.test")
        let item = try await store.add(photo, fileName: "page.jpg", at: start)
        let sender = OutboxSender(store: store, now: { start }) { _, _ in
            await gate.pass()
            throw APIFailure.noReply
        }
        let run = Task { await sender.send(everything: true) }
        await gate.someoneIsWaiting()
        try await store.remove(item.key)
        await gate.open()
        await run.value
        #expect(try await store.items().isEmpty)
        // Not even its notes come back with the failure.
        let inside = try #require(try FileManager.default.contentsOfDirectory(at: root, includingPropertiesForKeys: nil).first)
        #expect(try FileManager.default.contentsOfDirectory(atPath: inside.path).isEmpty)
    }

    @Test func aRefusedFileStaysInTheListAndIsNotSentAgain() async throws {
        let store = MemoryOutboxStore(), calls = Log<String>()
        await store.add(photo, fileName: "page.png", at: start)
        await store.add(Data("a,b".utf8), fileName: "b.csv", at: start + 1)
        let sender = OutboxSender(store: store, now: { start }) { _, name in
            await calls.add(name)
            if name == "page.png" { throw APIFailure.refused(Refusal(status: 422, code: "TYPE_MISMATCH")) }
            return Delivery(documentId: "d", alreadyThere: false)
        }
        await sender.send(everything: true)
        await sender.send(everything: true)
        #expect(await calls.items == ["page.png", "b.csv"])
        #expect(await store.items().map(\.refusal) == ["TYPE_MISMATCH"])
        // Chosen again under a name that fits, it gets another try.
        await store.add(photo, fileName: "page.jpg", at: start + 2)
        await sender.send(everything: true)
        #expect(await calls.items.last == "page.jpg")
        #expect(await store.items().isEmpty)
    }

    @Test func twoCallsAtOnceSendAPageOnce() async throws {
        let store = MemoryOutboxStore(), shelf = Shelf(), gate = Gate()
        await store.add(photo, fileName: "page.jpg", at: start)
        let sender = OutboxSender(store: store, now: { start }) { bytes, _ in
            await gate.pass()
            return try await shelf.take(bytes)
        }
        let first = Task { await sender.send(everything: false) }
        await gate.someoneIsWaiting()
        let second = Task { await sender.send(everything: false) }
        for _ in 0..<20 { await Task.yield() }
        await gate.open()
        await first.value
        await second.value
        #expect(await shelf.calls == 1)
    }

    @Test func aNetworkThatReturnsDuringAFailingRunIsNotMissed() async throws {
        let store = MemoryOutboxStore(), shelf = Shelf(), gate = Gate()
        await store.add(photo, fileName: "page.jpg", at: start)
        await shelf.set(isOffline: true)
        let sender = OutboxSender(store: store, now: { start }) { bytes, _ in
            let wasOffline = await shelf.isOffline
            await gate.pass()
            if wasOffline { throw APIFailure.offline }
            return try await shelf.take(bytes)
        }
        let failing = Task { await sender.send(everything: true) }
        await gate.someoneIsWaiting()
        await shelf.set(isOffline: false)
        let back = Task { await sender.send(everything: true) }
        for _ in 0..<50 { await Task.yield() }
        await gate.open()
        await failing.value
        await back.value
        #expect(await store.items().isEmpty)
        #expect(await shelf.documents == [photo])
    }

    @Test func beingSignedOutIsNotAFailedTry() async throws {
        let store = MemoryOutboxStore()
        await store.add(photo, fileName: "page.jpg", at: start)
        await OutboxSender(store: store, now: { start }) { _, _ in throw APIFailure.signedOut }.send(everything: true)
        #expect(await store.items().map(\.attempts) == [0])
        #expect(await store.items().map(\.nextAttemptAt) == [start])
    }

    @Test func aFailedPageWaitsLongerEachTime() async throws {
        #expect((1...9).map { OutboxSender.pause(after: $0) } == [30, 60, 120, 240, 480, 960, 1920, 3600, 3600])
        let store = MemoryOutboxStore(), time = Moving(start), calls = Log<Date>()
        await store.add(photo, fileName: "page.jpg", at: start)
        let sender = OutboxSender(store: store, now: { time.now }) { _, _ in
            await calls.add(time.now)
            throw APIFailure.refused(Refusal(status: 503, code: "BUSY", retryAfter: 45))
        }
        for seconds in [0, 44, 45] {
            time.now = start + TimeInterval(seconds)
            await sender.send(everything: false)
        }
        #expect(await calls.items == [start, start + 45])
    }

    @Test func aFileThatIsTooLargeIsToldApartFromABadOne() {
        // The server's own limit on a request answers 413 with a general code.
        #expect(OutboxSender.verdict(on: APIFailure.refused(Refusal(status: 413, code: "BAD_REQUEST"))) == .never(code: "TOO_LARGE"))
        #expect(OutboxSender.verdict(on: APIFailure.refused(Refusal(status: 422, code: "EMPTY"))) == .never(code: "EMPTY"))
        #expect(OutboxSender.verdict(on: APIFailure.refused(Refusal(status: 403, code: "READ_ONLY"))) == .notNow)
        #expect(OutboxSender.verdict(on: APIFailure.unreadable) == .later(wait: 0))
    }
}
