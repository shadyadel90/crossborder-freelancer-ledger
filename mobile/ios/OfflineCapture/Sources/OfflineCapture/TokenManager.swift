import Foundation

public struct TokenPair: Sendable, Equatable {
    public let access: String
    public let refresh: String
    public let expiresAt: Date

    public init(access: String, refresh: String, expiresAt: Date) {
        self.access = access
        self.refresh = refresh
        self.expiresAt = expiresAt
    }
}

public enum TokenError: Error, Equatable {
    case signedOut
}

/// Hands out a valid token. When it has expired, the first caller starts the refresh and every
/// other caller waits for that same one, so a refresh token is never spent twice.
public actor TokenManager {
    public typealias Refresh = @Sendable (_ refreshToken: String) async throws -> TokenPair

    private var pair: TokenPair?
    private var inFlight: Task<TokenPair, any Error>?
    private let refresh: Refresh
    private let now: @Sendable () -> Date
    private let margin: TimeInterval = 30

    public init(pair: TokenPair?, now: @escaping @Sendable () -> Date = { Date() }, refresh: @escaping Refresh) {
        self.pair = pair
        self.now = now
        self.refresh = refresh
    }

    public func accessToken() async throws -> String {
        guard let pair else { throw TokenError.signedOut }
        if pair.expiresAt.timeIntervalSince(now()) > margin { return pair.access }
        if let inFlight { return try await inFlight.value.access }

        let refresh = self.refresh
        let old = pair.refresh
        let task = Task { try await refresh(old) }
        inFlight = task
        defer { inFlight = nil }
        let fresh = try await task.value
        // Signing out while the refresh ran wins over the new token.
        guard self.pair != nil else { throw TokenError.signedOut }
        self.pair = fresh
        return fresh.access
    }

    public func signOut() {
        pair = nil
        inFlight?.cancel()
    }
}
