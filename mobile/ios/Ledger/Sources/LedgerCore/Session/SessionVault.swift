import Foundation

/// Everything the phone keeps about a sign-in, in one Keychain item.
public struct StoredSession: Codable, Equatable, Sendable {
    public var token: String
    public var expiresAt: Date
    public let email: String
    /// Kept so the app can open and take photos with no connection.
    public var me: Me?
    /// The server shows this code once. It stays here until the person says it is saved, so a crash
    /// on that screen does not lose it. Then it is erased.
    public var unsavedRecoveryCode: String?

    public init(token: String, expiresAt: Date, email: String, me: Me? = nil, unsavedRecoveryCode: String? = nil) {
        (self.token, self.expiresAt, self.email) = (token, expiresAt, email)
        (self.me, self.unsavedRecoveryCode) = (me, unsavedRecoveryCode)
    }
}

public protocol SessionVault: Sendable {
    func load() throws -> StoredSession?
    func save(_ session: StoredSession) throws
    func clear() throws
}

/// For previews and tests. Nothing survives a restart.
public final class MemoryVault: SessionVault, @unchecked Sendable {
    private let lock = NSLock()
    private var stored: StoredSession?

    public init(_ stored: StoredSession? = nil) { self.stored = stored }
    public func load() -> StoredSession? { lock.withLock { stored } }
    public func save(_ session: StoredSession) { lock.withLock { stored = session } }
    public func clear() { lock.withLock { stored = nil } }
}

#if canImport(Security)
import Security

/// The system Keychain. The item can be read only while the phone is unlocked, and it never leaves
/// this device in a backup.
public struct KeychainVault: SessionVault {
    public struct Failure: Error, Equatable { public let status: OSStatus }

    private let service: String

    public init(service: String = "ledger.session") { self.service = service }

    private var item: [CFString: Any] {
        [kSecClass: kSecClassGenericPassword, kSecAttrService: service, kSecAttrAccount: "current"]
    }

    public func load() throws -> StoredSession? {
        var query = item
        query[kSecReturnData] = true
        query[kSecMatchLimit] = kSecMatchLimitOne
        var found: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &found)
        if status == errSecItemNotFound { return nil }
        guard status == errSecSuccess, let data = found as? Data else { throw Failure(status: status) }
        // An item from an older version that cannot be read is the same as no sign-in.
        return try? JSONDecoder().decode(StoredSession.self, from: data)
    }

    public func save(_ session: StoredSession) throws {
        let data = try JSONEncoder().encode(session)
        let values: [CFString: Any] = [kSecValueData: data, kSecAttrAccessible: kSecAttrAccessibleWhenUnlockedThisDeviceOnly]
        var status = SecItemUpdate(item as CFDictionary, values as CFDictionary)
        if status == errSecItemNotFound {
            status = SecItemAdd(item.merging(values) { _, new in new } as CFDictionary, nil)
        }
        guard status == errSecSuccess else { throw Failure(status: status) }
    }

    public func clear() throws {
        let status = SecItemDelete(item as CFDictionary)
        guard status == errSecSuccess || status == errSecItemNotFound else { throw Failure(status: status) }
    }
}
#endif
