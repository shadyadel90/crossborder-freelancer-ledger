#if canImport(GRDB)
import Foundation
import GRDB

/// The outbox in a database encrypted with SQLCipher through GRDB. The app does not use it.
///
/// This file is skipped until GRDB is added in a build that includes SQLCipher. Plain GRDB has
/// no `usePassphrase`, so a build without encryption fails to compile instead of silently
/// writing pages in the clear.
public final class EncryptedOutboxStore: OutboxStore {
    private let queue: DatabaseQueue

    /// - Parameters:
    ///   - path: A file of its own for each account.
    ///   - passphrase: 32 random bytes kept in the Keychain, readable only while this device is
    ///     unlocked, and never derived from anything the person types.
    public init(path: String, passphrase: Data) throws {
        var configuration = Configuration()
        configuration.prepareDatabase { try $0.usePassphrase(passphrase) }
        queue = try DatabaseQueue(path: path, configuration: configuration)
        var migrator = DatabaseMigrator()
        migrator.registerMigration("outbox") { db in
            try db.create(table: "outbox") { t in
                t.primaryKey("key", .text)
                t.column("capturedAt", .datetime).notNull()
                t.column("notes", .blob).notNull()
                t.column("page", .blob).notNull()
            }
        }
        try migrator.migrate(queue)
    }

    @discardableResult
    public func add(_ bytes: Data, fileName: String, at time: Date) async throws -> OutboxItem {
        let item = OutboxItem(bytes: bytes, fileName: fileName, capturedAt: time)
        return try await queue.write { db in
            if let notes = try Data.fetchOne(db, sql: "SELECT notes FROM outbox WHERE key = ?", arguments: [item.key]) {
                let known = try JSONDecoder().decode(OutboxItem.self, from: notes)
                if known.refusal == nil { return known }
            }
            try db.execute(
                sql: "INSERT OR REPLACE INTO outbox (key, capturedAt, notes, page) VALUES (?, ?, ?, ?)",
                arguments: [item.key, item.capturedAt, try JSONEncoder().encode(item), bytes])
            return item
        }
    }

    public func items() async throws -> [OutboxItem] {
        let rows = try await queue.read { db in try Data.fetchAll(db, sql: "SELECT notes FROM outbox ORDER BY capturedAt, key") }
        return try rows.map { try JSONDecoder().decode(OutboxItem.self, from: $0) }
    }

    public func bytes(for key: String) async throws -> Data {
        let found = try await queue.read { db in try Data.fetchOne(db, sql: "SELECT page FROM outbox WHERE key = ?", arguments: [key]) }
        guard let found else { throw CocoaError(.fileNoSuchFile) }
        return found
    }

    public func update(_ item: OutboxItem) async throws {
        let notes = try JSONEncoder().encode(item)
        try await queue.write { db in
            try db.execute(sql: "UPDATE outbox SET notes = ? WHERE key = ?", arguments: [notes, item.key])
        }
    }

    public func remove(_ key: String) async throws {
        try await queue.write { db in try db.execute(sql: "DELETE FROM outbox WHERE key = ?", arguments: [key]) }
    }

    public func removeAll() async throws {
        try await queue.write { db in try db.execute(sql: "DELETE FROM outbox") }
    }
}
#endif
