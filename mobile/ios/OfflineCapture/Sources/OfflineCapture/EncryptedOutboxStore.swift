#if canImport(GRDB)
import Foundation
import GRDB

/// The outbox on disk, encrypted with SQLCipher through GRDB.
///
/// This file is skipped until GRDB is added in a build that includes SQLCipher. Plain GRDB has
/// no `usePassphrase`, so a build without encryption fails to compile instead of silently
/// writing receipts in the clear.
public final class EncryptedOutboxStore: OutboxStore {
    private let queue: DatabaseQueue

    /// - Parameter passphrase: 32 random bytes kept in the Keychain, readable only while this
    ///   device is unlocked, and never derived from anything the person types.
    public init(path: String, passphrase: Data) throws {
        var configuration = Configuration()
        configuration.prepareDatabase { try $0.usePassphrase(passphrase) }
        queue = try DatabaseQueue(path: path, configuration: configuration)
        var migrator = DatabaseMigrator()
        migrator.registerMigration("outbox") { db in
            try db.create(table: "outbox") { t in
                t.primaryKey("idempotencyKey", .text)
                t.column("nextAttemptAt", .datetime).notNull().indexed()
                t.column("capturedAt", .datetime).notNull()
                t.column("body", .blob).notNull()
            }
        }
        try migrator.migrate(queue)
    }

    public func save(_ item: OutboxItem) async throws {
        let body = try JSONEncoder().encode(item)
        try await queue.write { db in
            try db.execute(
                sql: "INSERT OR REPLACE INTO outbox (idempotencyKey, nextAttemptAt, capturedAt, body) VALUES (?, ?, ?, ?)",
                arguments: [item.idempotencyKey, item.nextAttemptAt, item.capturedAt, body])
        }
    }

    public func due(at date: Date) async throws -> [OutboxItem] {
        let rows = try await queue.read { db in
            try Data.fetchAll(db, sql: "SELECT body FROM outbox WHERE nextAttemptAt <= ? ORDER BY capturedAt", arguments: [date])
        }
        return try rows.map { try JSONDecoder().decode(OutboxItem.self, from: $0) }
    }

    public func remove(_ key: String) async throws {
        try await queue.write { db in
            try db.execute(sql: "DELETE FROM outbox WHERE idempotencyKey = ?", arguments: [key])
        }
    }

    public func count() async throws -> Int {
        try await queue.read { db in try Int.fetchOne(db, sql: "SELECT count(*) FROM outbox") ?? 0 }
    }
}
#endif
