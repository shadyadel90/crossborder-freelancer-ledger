#if canImport(CryptoKit)
import CryptoKit
#else
import Crypto
#endif
import Foundation

/// The outbox on disk: two files for each page, in a folder for each account.
///
/// `<key>.page` holds the bytes and decides whether the page exists. `<key>.json` holds the notes. So
/// a crash between the two writes, or notes that cannot be read, never lose a page: it comes back
/// with fresh notes, and the server spots it if it was already delivered.
public actor FileOutboxStore: OutboxStore {
    private let folder: URL

    /// The folder's name is a hash, so a list of files does not show whose they are.
    public init(root: URL, account email: String) {
        let tidy = email.trimmingCharacters(in: .whitespacesAndNewlines).precomposedStringWithCanonicalMapping.lowercased()
        folder = root.appendingPathComponent(hex(SHA256.hash(data: Data("outbox:\(tidy)".utf8))), isDirectory: true)
    }

    @discardableResult
    public func add(_ bytes: Data, fileName: String, at time: Date) throws -> OutboxItem {
        let item = OutboxItem(bytes: bytes, fileName: fileName, capturedAt: time)
        if exists(item.key), let known = notes(item.key), known.refusal == nil { return known }
        try prepareFolder()
        try write(bytes, to: page(item.key))
        try write(JSONEncoder().encode(item), to: note(item.key))
        return item
    }

    public func items() throws -> [OutboxItem] {
        guard FileManager.default.fileExists(atPath: folder.path) else { return [] }
        return try FileManager.default.contentsOfDirectory(atPath: folder.path)
            .filter { $0.hasSuffix(".page") }
            .map { name in
                let key = String(name.dropLast(".page".count))
                return notes(key) ?? recovered(key)
            }
            .sorted { ($0.capturedAt, $0.key) < ($1.capturedAt, $1.key) }
    }

    public func bytes(for key: String) throws -> Data { try Data(contentsOf: page(key)) }

    public func update(_ item: OutboxItem) throws {
        guard exists(item.key) else { return }
        try write(JSONEncoder().encode(item), to: note(item.key))
    }

    /// The page goes first. If the app stops between the two, only notes about nothing are left.
    public func remove(_ key: String) throws {
        if exists(key) { try FileManager.default.removeItem(at: page(key)) }
        try? FileManager.default.removeItem(at: note(key))
    }

    public func removeAll() throws {
        guard FileManager.default.fileExists(atPath: folder.path) else { return }
        try FileManager.default.removeItem(at: folder)
    }

    private func page(_ key: String) -> URL { folder.appendingPathComponent("\(key).page") }
    private func note(_ key: String) -> URL { folder.appendingPathComponent("\(key).json") }
    private func exists(_ key: String) -> Bool { FileManager.default.fileExists(atPath: page(key).path) }

    private func notes(_ key: String) -> OutboxItem? {
        (try? Data(contentsOf: note(key))).flatMap { try? JSONDecoder().decode(OutboxItem.self, from: $0) }
    }

    private func recovered(_ key: String) -> OutboxItem {
        let start = (try? Data(contentsOf: page(key), options: .mappedIfSafe)) ?? Data()
        let made = (try? FileManager.default.attributesOfItem(atPath: page(key).path))?[.creationDate] as? Date
        return OutboxItem(key: key, fileName: FileKind.name(for: start), capturedAt: made ?? .distantPast)
    }

    private func prepareFolder() throws {
        guard !FileManager.default.fileExists(atPath: folder.path) else { return }
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        #if canImport(Darwin)
        // A backup may be stored without encryption, and complete protection does not apply to it.
        var place = folder
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try place.setResourceValues(values)
        #endif
    }

    private func write(_ data: Data, to file: URL) throws {
        #if canImport(Darwin)
        // Complete protection: iOS makes the file unreadable whenever the phone is locked.
        try data.write(to: file, options: [.atomic, .completeFileProtection])
        #else
        try data.write(to: file, options: .atomic)
        #endif
    }
}

/// For previews and tests. Nothing survives a restart.
public actor MemoryOutboxStore: OutboxStore {
    private var kept: [String: (item: OutboxItem, bytes: Data)] = [:]

    public init() {}

    @discardableResult
    public func add(_ bytes: Data, fileName: String, at time: Date) -> OutboxItem {
        let item = OutboxItem(bytes: bytes, fileName: fileName, capturedAt: time)
        if let known = kept[item.key]?.item, known.refusal == nil { return known }
        kept[item.key] = (item, bytes)
        return item
    }

    public func items() -> [OutboxItem] { kept.values.map(\.item).sorted { ($0.capturedAt, $0.key) < ($1.capturedAt, $1.key) } }

    public func bytes(for key: String) throws -> Data {
        guard let bytes = kept[key]?.bytes else { throw CocoaError(.fileNoSuchFile) }
        return bytes
    }

    public func update(_ item: OutboxItem) {
        if kept[item.key] != nil { kept[item.key]?.item = item }
    }

    public func remove(_ key: String) { kept[key] = nil }
    public func removeAll() { kept = [:] }
}
