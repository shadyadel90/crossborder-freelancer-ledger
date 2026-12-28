import Foundation

/// Holds the one token, renews it, and lets it go.
///
/// A renewal ends the old token, so it must happen once however many callers are waiting. Each
/// sign-in gets a ticket. Anything that comes back for an older ticket is thrown away, which is how
/// signing out wins over a renewal that is still running.
public actor SessionKeeper {
    public typealias Renew = @Sendable (_ token: String) async throws -> IssuedSession
    public typealias End = @Sendable (_ token: String) async -> Void

    private let vault: any SessionVault
    private let renewCall: Renew
    private let endCall: End
    private let now: @Sendable () -> Date

    public private(set) var held: StoredSession?
    public private(set) var ticket = 0
    private var renewal: Task<Void, Never>?
    private var tryAgainAt: Date?
    private var onEnded: (@Sendable (Int) async -> Void)?

    /// A phone token lasts 30 days. A week after it was made it is swapped for a new one, so a phone
    /// in use stays signed in.
    static let renewWhenLeft: TimeInterval = 23 * 86_400

    public init(vault: any SessionVault, now: @escaping @Sendable () -> Date = { Date() }, renew: @escaping Renew, end: @escaping End) {
        (self.vault, self.now, self.renewCall, self.endCall) = (vault, now, renew, end)
    }

    /// Called when the server says that a session is over, which is not the same as signing out here.
    public func whenEnded(_ action: @escaping @Sendable (_ ticket: Int) async -> Void) { onEnded = action }

    /// Reads what the last run left. Throws while the phone is locked, which must not look like a sign-out.
    public func restore() throws -> StoredSession? {
        if held == nil { held = try vault.load() }
        return held
    }

    /// Starts a new sign-in and returns its ticket.
    ///
    /// If the Keychain refuses to store it, the session still works until the app closes. Failing here
    /// would throw away a recovery code that the server will not show again.
    @discardableResult
    public func begin(_ issued: IssuedSession, email: String) -> Int {
        ticket += 1
        renewal = nil
        tryAgainAt = nil
        keep(StoredSession(token: issued.token, expiresAt: expiry(issued), email: email, unsavedRecoveryCode: issued.recoveryCode))
        return ticket
    }

    public func remember(_ me: Me, for ticket: Int) {
        guard ticket == self.ticket, var session = held else { return }
        session.me = me
        keep(session)
    }

    public func keep(recoveryCode: String, for ticket: Int) {
        guard ticket == self.ticket, var session = held else { return }
        session.unsavedRecoveryCode = recoveryCode
        keep(session)
    }

    public func recoveryCodeIsSaved() {
        guard var session = held else { return }
        session.unsavedRecoveryCode = nil
        keep(session)
    }

    /// A token to send now. Renews it first when it is old enough.
    public func token(for ticket: Int) async throws -> String {
        guard ticket == self.ticket, let session = held else { throw APIFailure.signedOut }
        let due = session.expiresAt.timeIntervalSince(now()) < Self.renewWhenLeft && (tryAgainAt.map { now() >= $0 } ?? true)
        if renewal == nil, due {
            // Its own task, so a caller that is cancelled does not cancel it for the others.
            renewal = Task { await self.renew(session, for: ticket) }
        }
        await renewal?.value
        guard ticket == self.ticket, let session = held else { throw APIFailure.signedOut }
        return session.token
    }

    /// The server refused `old`. Either it was renewed meanwhile, and there is a newer one, or the
    /// session is over.
    public func token(afterRefusalOf old: String, for ticket: Int) async throws -> String {
        await renewal?.value
        guard ticket == self.ticket, let session = held else { throw APIFailure.signedOut }
        guard session.token == old else { return session.token }
        await drop()
        throw APIFailure.signedOut
    }

    /// Signs out here at once and tells the server if it can.
    public func signOut() async throws {
        let token = held?.token, running = renewal
        let cleared = Result { try forget() }
        // A renewal that is still running ends the token it brings back. See `renew`.
        if let token, running == nil { await endCall(token) }
        await running?.value
        try cleared.get()
    }

    /// For an account that the server has already closed.
    public func forget() throws {
        ticket += 1
        held = nil
        renewal = nil
        tryAgainAt = nil
        try vault.clear()
    }

    private func drop() async {
        let ended = ticket
        try? forget()
        await onEnded?(ended)
    }

    private func renew(_ old: StoredSession, for mine: Int) async {
        do {
            let issued = try await renewCall(old.token)
            guard mine == ticket, var session = held else {
                await endCall(issued.token)
                return
            }
            session.token = issued.token
            session.expiresAt = expiry(issued)
            keep(session)
            renewal = nil
        } catch {
            guard mine == ticket else {
                // The server may not have seen the renewal, and then the old token still works.
                await endCall(old.token)
                return
            }
            renewal = nil
            if case APIFailure.refused(let refusal) = error, refusal.code == "SIGN_IN" {
                await drop()
            } else {
                // The old token is good for weeks. Without a pause every call would try this again.
                tryAgainAt = now().addingTimeInterval(300)
            }
        }
    }

    private func keep(_ session: StoredSession) {
        held = session
        try? vault.save(session)
    }

    private func expiry(_ issued: IssuedSession) -> Date {
        // Without a readable date the token is treated as due for renewal, and the server decides.
        Instant.date(from: issued.expiresAt) ?? now()
    }
}
