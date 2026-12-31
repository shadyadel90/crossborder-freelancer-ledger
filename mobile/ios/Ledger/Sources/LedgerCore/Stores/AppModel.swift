import Foundation
import Observation

/// The few things that are not secret and not about money.
@MainActor
public protocol AppSettings: AnyObject {
    var language: Language? { get set }
    var hasRunBefore: Bool { get set }
    /// Whether this phone gives notices of the dates.
    var givesNotices: Bool { get set }
    /// When each notice comes or came, so that none is given twice. It holds the ids of rules and no words.
    var noticeTimes: [String: Date] { get set }
}

@MainActor
public final class UserDefaultsSettings: AppSettings {
    private let defaults: UserDefaults
    public init(_ defaults: UserDefaults = .standard) { self.defaults = defaults }

    public var language: Language? {
        get { defaults.string(forKey: "language").flatMap(Language.init(rawValue:)) }
        set { defaults.set(newValue?.rawValue, forKey: "language") }
    }
    public var hasRunBefore: Bool {
        get { defaults.bool(forKey: "hasRunBefore") }
        set { defaults.set(newValue, forKey: "hasRunBefore") }
    }
    public var givesNotices: Bool {
        get { defaults.bool(forKey: "givesNotices") }
        set { defaults.set(newValue, forKey: "givesNotices") }
    }
    public var noticeTimes: [String: Date] {
        get { defaults.dictionary(forKey: "noticeTimes") as? [String: Date] ?? [:] }
        set { defaults.set(newValue, forKey: "noticeTimes") }
    }
}

/// Who is signed in, and what the app shows because of it.
@MainActor
@Observable
public final class AppModel {
    public enum Phase {
        case starting
        /// Something stood in the way of opening the ledger. The person is still signed in.
        case stuck(Message)
        case signedOut
        case recoveryCode(String)
        case signedIn(Workspace)
    }

    public private(set) var phase = Phase.starting
    /// For the sign-up page. It stays for as long as the app is open.
    public let countries: Loader<[Place]>
    /// The server ended the session, so the person should hear why they see the sign-in screen.
    public private(set) var wasEnded = false
    public var language: Language {
        didSet { settings.language = language }
    }

    @ObservationIgnored private let transport: any Transport
    @ObservationIgnored private let accounts: AccountAPI
    @ObservationIgnored private let keeper: SessionKeeper
    @ObservationIgnored private let vault: any SessionVault
    @ObservationIgnored private let settings: any AppSettings
    @ObservationIgnored private let bell: any NoticeBell
    @ObservationIgnored private let outbox: @Sendable (_ email: String) -> any OutboxStore
    @ObservationIgnored private let now: @Sendable () -> Date

    public init(
        transport: any Transport, vault: any SessionVault, settings: any AppSettings, systemLanguages: [String],
        bell: any NoticeBell = SilentBell(), now: @escaping @Sendable () -> Date = { Date() }, outbox: @escaping @Sendable (_ email: String) -> any OutboxStore
    ) {
        let accounts = AccountAPI(transport: transport)
        (self.transport, self.accounts, self.vault, self.settings, self.bell, self.outbox, self.now) = (transport, accounts, vault, settings, bell, outbox, now)
        countries = Loader { try await accounts.countries() }
        keeper = SessionKeeper(vault: vault, now: now, renew: { try await accounts.renew($0) }, end: { await accounts.end($0) })
        language = settings.language ?? Language.preferred(from: systemLanguages)
    }

    public var workspace: Workspace? {
        if case .signedIn(let workspace) = phase { workspace } else { nil }
    }

    public var wording: Wording { Wording(language, country: workspace?.me.country) }

    /// Opens the app where the last run left it. Also the way to try again when that did not work.
    public func start() async {
        phase = .starting
        await keeper.whenEnded { [weak self] _ in await self?.sessionEnded() }
        do {
            // The Keychain outlives an app that was deleted. A fresh install starts signed out.
            if !settings.hasRunBefore {
                try vault.clear()
                settings.hasRunBefore = true
            }
            guard let kept = try await keeper.restore() else {
                if settings.givesNotices {
                    settings.givesNotices = false
                    await bell.set([])
                }
                return phase = .signedOut
            }
            if let code = kept.unsavedRecoveryCode { return phase = .recoveryCode(code) }
        } catch {
            return phase = .stuck(.authLocked)
        }
        await enter()
    }

    public func signIn(email: String, password: String) async -> Problem? {
        await begin(email) { try await self.accounts.signIn(email: Typed.text(email), password: password) }
    }

    public func signUp(email: String, password: String, name: String, country: Country) async -> Problem? {
        await begin(email) { try await self.accounts.signUp(email: Typed.text(email), password: password, name: Typed.text(name), country: country) }
    }

    public func recover(email: String, code: String, password: String) async -> Problem? {
        await begin(email) { try await self.accounts.recover(email: Typed.text(email), code: Typed.text(code), password: password) }
    }

    public func accept(invitation: String, email: String, password: String, name: String) async -> Problem? {
        await begin(email) {
            try await self.accounts.accept(invitation: Typed.text(invitation), email: Typed.text(email), password: password, name: Typed.text(name))
        }?.aboutInvitation
    }

    public func recoveryCodeIsSaved() async {
        await keeper.recoveryCodeIsSaved()
        await enter()
    }

    public func signOut() async {
        let left = workspace
        left?.capture.stop()
        wasEnded = false
        phase = .signedOut
        let quiet = Task { await left?.reminders.stop() }
        do { try await keeper.signOut() } catch { phase = .stuck(.authLocked) }
        await quiet.value
    }

    public func close(password: String) async -> Problem? {
        guard let workspace else { return .signedOut }
        if let problem = await workspace.close(password: password) { return problem }
        try? await keeper.forget()
        wasEnded = false
        phase = .signedOut
        await workspace.reminders.stop()
        return nil
    }

    private func begin(_ email: String, _ call: () async throws -> IssuedSession) async -> Problem? {
        do {
            let issued = try await call()
            await keeper.begin(issued, email: Typed.text(email))
            wasEnded = false
            if let code = issued.recoveryCode { phase = .recoveryCode(code) } else { await enter() }
            return nil
        } catch {
            return Problem(error)
        }
    }

    private func enter() async {
        guard let session = await keeper.held else { return phase = .signedOut }
        let ticket = await keeper.ticket
        let api = LedgerAPI(transport: transport, keeper: keeper, ticket: ticket)
        do {
            // Kept from the last run, so taking a photo needs no connection. A role does not change.
            let me: Me
            if let known = session.me { me = known } else { me = try await api.me() }
            await keeper.remember(me, for: ticket)
            let made = Workspace(me: me, api: api, outbox: outbox(session.email), settings: settings, bell: bell, now: now) { [weak self, language = self.language] in
                Wording(self?.language ?? language, country: me.country)
            }
            phase = .signedIn(made)
            await made.capture.refresh()
        } catch APIFailure.signedOut {
            sessionEnded()
        } catch {
            phase = .stuck(Problem(error).isOffline ? .errOffline : .errFailed)
        }
    }

    private func sessionEnded() {
        let left = workspace
        left?.capture.stop()
        wasEnded = true
        phase = .signedOut
        if let left { Task { await left.reminders.stop() } }
    }
}

#if canImport(Security)
extension AppModel {
    /// The app as it runs on a phone. Tests put their own parts in instead.
    public static func live(server: URL) -> AppModel {
        let outbox = URL.applicationSupportDirectory.appending(path: "Outbox", directoryHint: .isDirectory)
        return AppModel(
            transport: URLSessionTransport(base: server), vault: KeychainVault(), settings: UserDefaultsSettings(),
            systemLanguages: Locale.preferredLanguages, bell: PhoneBell(), outbox: { FileOutboxStore(root: outbox, account: $0) })
    }
}
#endif
