import Foundation
import Testing
@testable import OfflineCapture

private actor Counter {
    private(set) var value = 0
    func next() -> Int { value += 1; return value }
}

private struct FakeUploader: DocumentUploader {
    let answer: @Sendable (OutboxItem) async throws -> UploadResult
    func upload(_ item: OutboxItem) async throws -> UploadResult { try await answer(item) }
}

private let start = Date(timeIntervalSince1970: 1_800_000_000)

@Test func manyCallersShareOneRefresh() async throws {
    let calls = Counter()
    let old = TokenPair(access: "old", refresh: "r1", expiresAt: start)
    let manager = TokenManager(pair: old, now: { start }) { _ in
        let n = await calls.next()
        try await Task.sleep(for: .milliseconds(20))
        return TokenPair(access: "new\(n)", refresh: "r2", expiresAt: start.addingTimeInterval(600))
    }
    let tokens = try await withThrowingTaskGroup(of: String.self) { group in
        for _ in 0..<20 { group.addTask { try await manager.accessToken() } }
        return try await group.reduce(into: Set<String>()) { $0.insert($1) }
    }
    #expect(tokens == ["new1"])
    #expect(await calls.value == 1)
}

@Test func signedOutHasNoToken() async {
    let manager = TokenManager(pair: nil) { _ in throw TokenError.signedOut }
    await #expect(throws: TokenError.signedOut) { try await manager.accessToken() }
}

@Test func sameBytesAreOneItem() async throws {
    let store = MemoryOutboxStore()
    await store.save(OutboxItem(fileName: "a.jpg", bytes: Data([1, 2]), capturedAt: start))
    await store.save(OutboxItem(fileName: "b.jpg", bytes: Data([1, 2]), capturedAt: start))
    #expect(await store.count() == 1)
}

@Test func aFailedUploadWaitsAndADuplicateCountsAsSent() async throws {
    let store = MemoryOutboxStore()
    await store.save(OutboxItem(fileName: "a.jpg", bytes: Data([1]), capturedAt: start))
    let offline = OutboxSyncer(store: store, uploader: FakeUploader { _ in throw URLError(.notConnectedToInternet) })
    #expect(try await offline.sync(now: start).waiting == 1)
    #expect(await store.due(at: start.addingTimeInterval(29)).isEmpty)
    let online = OutboxSyncer(store: store, uploader: FakeUploader { _ in .duplicate })
    let report = try await online.sync(now: start.addingTimeInterval(30))
    #expect(report.sent == 1)
    #expect(report.waiting == 0)
}

@Test func theStubNeverCharges() async {
    #expect(await StubSubscriptionGate().currentPlan() == .free)
}
