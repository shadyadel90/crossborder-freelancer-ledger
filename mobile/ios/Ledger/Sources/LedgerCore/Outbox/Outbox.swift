#if canImport(CryptoKit)
import CryptoKit
#else
import Crypto
#endif
import Foundation

/// A page kept on this phone until the server has it.
///
/// Its key is the SHA-256 of its bytes, the same value the server uses to spot duplicates. That is
/// what makes a second try after a lost reply harmless.
public struct OutboxItem: Codable, Sendable, Equatable, Identifiable {
    public var id: String { key }
    public let key: String
    public let fileName: String
    public let capturedAt: Date
    public var attempts: Int
    public var nextAttemptAt: Date
    /// Why the server will never take this file. It stays in the list so the person can see that.
    public var refusal: String?

    public init(bytes: Data, fileName: String, capturedAt: Date) {
        self.init(key: Self.key(of: bytes), fileName: fileName, capturedAt: capturedAt)
    }

    init(key: String, fileName: String, capturedAt: Date) {
        (self.key, self.fileName, self.capturedAt) = (key, fileName, capturedAt)
        (attempts, nextAttemptAt, refusal) = (0, capturedAt, nil)
    }

    public static func key(of bytes: Data) -> String { hex(SHA256.hash(data: bytes)) }
}

func hex(_ digest: SHA256.Digest) -> String {
    let digits = Array("0123456789abcdef")
    return String(digest.flatMap { [digits[Int($0 >> 4)], digits[Int($0 & 15)]] })
}

public protocol OutboxStore: Sendable {
    /// Keeps a page. The same bytes twice are one page. If the server refused them before, perhaps
    /// because of their name, they get another try.
    @discardableResult
    func add(_ bytes: Data, fileName: String, at time: Date) async throws -> OutboxItem
    /// Oldest first.
    func items() async throws -> [OutboxItem]
    func bytes(for key: String) async throws -> Data
    /// Changes the notes of a page that is still here. A page that was removed stays removed.
    func update(_ item: OutboxItem) async throws
    func remove(_ key: String) async throws
    func removeAll() async throws
}

/// The server's limit for one file.
public let uploadLimit = 10 * 1024 * 1024

/// The kinds of file the server takes, told from their first bytes.
public enum FileKind: String, Sendable {
    case jpg, png, pdf

    public init?(_ bytes: Data) {
        if bytes.starts(with: [0xFF, 0xD8, 0xFF]) { self = .jpg }
        else if bytes.starts(with: [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]) { self = .png }
        else if bytes.starts(with: Array("%PDF-".utf8)) { self = .pdf }
        else { return nil }
    }

    /// The server compares name and content, so the name of a photo has to follow its bytes.
    public static func name(for bytes: Data) -> String { "page.\(FileKind(bytes)?.rawValue ?? "csv")" }
}
