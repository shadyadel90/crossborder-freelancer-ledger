import CryptoKit
import Foundation

/// A receipt photo waiting to be sent. Its key is the SHA-256 of its bytes, the same value the
/// server uses to spot duplicates, so sending it twice cannot create two documents.
public struct OutboxItem: Codable, Sendable, Equatable, Identifiable {
    public var id: String { idempotencyKey }
    public let idempotencyKey: String
    public let fileName: String
    public let bytes: Data
    public let capturedAt: Date
    public var attempts: Int
    public var nextAttemptAt: Date

    public init(fileName: String, bytes: Data, capturedAt: Date) {
        self.idempotencyKey = SHA256.hash(data: bytes).map { String(format: "%02x", $0) }.joined()
        self.fileName = fileName
        self.bytes = bytes
        self.capturedAt = capturedAt
        self.attempts = 0
        self.nextAttemptAt = capturedAt
    }
}

public protocol OutboxStore: Sendable {
    func save(_ item: OutboxItem) async throws
    func due(at date: Date) async throws -> [OutboxItem]
    func remove(_ key: String) async throws
    func count() async throws -> Int
}

/// For previews and tests. Nothing survives a restart. See EncryptedOutboxStore for the real one.
public actor MemoryOutboxStore: OutboxStore {
    private var items: [String: OutboxItem] = [:]
    public init() {}
    public func save(_ item: OutboxItem) { items[item.idempotencyKey] = item }
    public func due(at date: Date) -> [OutboxItem] {
        items.values.filter { $0.nextAttemptAt <= date }.sorted { $0.capturedAt < $1.capturedAt }
    }
    public func remove(_ key: String) { items[key] = nil }
    public func count() -> Int { items.count }
}

public enum UploadResult: Sendable, Equatable {
    case accepted
    /// The server already has these bytes, which is what a retry after a lost reply looks like.
    case duplicate
    /// The file itself was refused. Sending it again would not help.
    case refused(code: String)
}

public protocol DocumentUploader: Sendable {
    func upload(_ item: OutboxItem) async throws -> UploadResult
}

public struct SyncReport: Sendable, Equatable {
    public var sent = 0
    public var refused: [String] = []
    public var waiting = 0
}

/// Sends what is due. A captured receipt never becomes a ledger entry here: reading, confirming
/// and locking happen later, with the person looking at the fields.
public actor OutboxSyncer {
    private let store: any OutboxStore
    private let uploader: any DocumentUploader
    private var running: Task<SyncReport, any Error>?

    public init(store: any OutboxStore, uploader: any DocumentUploader) {
        self.store = store
        self.uploader = uploader
    }

    public func sync(now: Date = Date()) async throws -> SyncReport {
        if let running { return try await running.value }
        let task = Task { try await self.drain(now: now) }
        running = task
        defer { running = nil }
        return try await task.value
    }

    private func drain(now: Date) async throws -> SyncReport {
        var report = SyncReport()
        let due = try await store.due(at: now)
        for var item in due {
            do {
                let result = try await uploader.upload(item)
                switch result {
                case .accepted, .duplicate:
                    try await store.remove(item.idempotencyKey)
                    report.sent += 1
                case .refused(let code):
                    try await store.remove(item.idempotencyKey)
                    report.refused.append(code)
                }
            } catch {
                item.attempts += 1
                // 30 s, 1 min, 2 min and so on, up to an hour.
                let delay = min(30 * pow(2, Double(item.attempts - 1)), 3600)
                item.nextAttemptAt = now.addingTimeInterval(delay)
                try await store.save(item)
            }
        }
        report.waiting = try await store.count()
        return report
    }
}
