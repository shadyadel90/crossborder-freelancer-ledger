import Foundation
import Observation

/// Everything one signed-in person sees. It is made at sign-in and thrown away at sign-out, so
/// nothing of one person is left for the next.
@MainActor
@Observable
public final class Workspace {
    public let me: Me
    public let overview: Loader<Overview>
    public let setAside: Loader<SetAside>
    public let deadlines: Loader<DeadlineList>
    public let rules: Loader<RuleNotes>
    public let documents: PagedLoader<DocumentSummary>
    public let entries: PagedLoader<Entry>
    public let capture: CaptureStore

    @ObservationIgnored private let api: LedgerAPI
    @ObservationIgnored private let now: @Sendable () -> Date
    @ObservationIgnored private var openPage: PageStore?

    public init(me: Me, api: LedgerAPI, outbox: any OutboxStore, now: @escaping @Sendable () -> Date = { Date() }) {
        (self.me, self.api, self.now) = (me, api, now)
        overview = Loader { try await api.overview() }
        setAside = Loader { try await api.setAside() }
        deadlines = Loader { try await api.deadlines() }
        rules = Loader { try await api.rules() }
        documents = PagedLoader { try await api.documents(before: $0) }
        entries = PagedLoader { try await api.entries(before: $0) }
        capture = CaptureStore(store: outbox, now: now) { try await api.upload($0, fileName: $1) }
        capture.whenDelivered { [weak self] in await self?.pagesChanged() }
    }

    public var canChange: Bool { me.role == .owner }

    /// The page that is open, or a new one. A line and its page share it, so locking the line shows on
    /// the page. Only the last one is kept, because its pictures take memory.
    public func page(_ id: String) -> PageStore {
        if let openPage, openPage.id == id { return openPage }
        let page = PageStore(id: id, api: api) { [weak self] in await self?.pagesChanged() }
        openPage = page
        return page
    }

    public func editor(line: Int, of reading: Reading) -> LineEditor? {
        guard reading.lines.indices.contains(line) else { return nil }
        return LineEditor(target: .line(line, extraction: reading.extractionId), proposal: reading.lines[line], homeCurrency: me.homeCurrency, api: api) { [weak self] in
            await self?.ledgerChanged()
        }
    }

    public func editorByHand() -> LineEditor {
        LineEditor(target: .byHand, proposal: nil, homeCurrency: me.homeCurrency, api: api) { [weak self] in await self?.ledgerChanged() }
    }

    /// Adds a new entry beside the old one, which stays. The server keeps the first rate.
    public func correct(_ entry: Entry, amount: String) async -> Problem? {
        do {
            _ = try await api.correct(entry.entryId, amount: Typed.number(amount))
        } catch {
            return Problem(error)
        }
        await ledgerChanged()
        return nil
    }

    public func check(_ entry: Entry, state: Entry.Check.State, note: String) async -> Problem? {
        let text = Typed.text(note), kept = text.isEmpty ? nil : text
        do {
            try await api.check(entry.entryId, state: state, note: kept)
        } catch {
            return Problem(error)
        }
        // There is no call that reads one entry, and the list may be many parts long. The server has
        // just stored these words, so they are shown until the list is loaded again.
        var checked = entries.items?.first { $0.id == entry.id } ?? entry
        checked.check = Entry.Check(state: state, note: kept, by: me.name, at: Instant.text(from: now()))
        entries.replace(checked)
        return nil
    }

    /// Changes how the tax of this year is counted. The first screen shows the same figure, so it is loaded again.
    public func choose(_ way: TaxWay) async -> Problem? {
        guard let year = (setAside.value ?? overview.value?.setAside)?.taxYear else { return .failed }
        do {
            setAside.show(try await api.choose(way, taxYear: year))
        } catch {
            return Problem(error).aboutPercent
        }
        await overview.load()
        return nil
    }

    public func invite() async -> Result<Invitation, Problem> {
        do { return .success(try await api.invite()) } catch { return .failure(Problem(error)) }
    }

    public func csv() async -> Result<Data, Problem> {
        do { return .success(try await api.csv()) } catch { return .failure(Problem(error)) }
    }

    public func changePassword(current: String, new: String) async -> Problem? {
        do { try await api.changePassword(current: current, new: new) } catch { return Problem(error).aboutPassword }
        return nil
    }

    func close(password: String) async -> Problem? {
        do { try await api.closeAccount(password: password) } catch { return Problem(error).aboutPassword }
        await capture.removeAll()
        return nil
    }

    private func pagesChanged() async {
        async let list: Void = documents.load()
        async let first: Void = overview.load()
        _ = await (list, first)
    }

    private func ledgerChanged() async {
        async let pages: Void = pagesChanged()
        async let ledger: Void = entries.load()
        async let aside: Void = setAside.load()
        async let page: Void? = openPage?.detail.load()
        _ = await (pages, ledger, aside, page)
    }
}

extension Problem {
    /// The server uses one code for a wrong sign-in and a wrong password. Here only the password was asked.
    var aboutPassword: Problem {
        if case .refused("WRONG_SIGN_IN", let wait) = self { .refused(code: "WRONG_PASSWORD", retryAfter: wait) } else { self }
    }

    /// A percentage that is too long is refused before the server looks at it.
    var aboutPercent: Problem {
        if case .refused("BAD_REQUEST", let wait) = self { .refused(code: "BAD_PERCENT", retryAfter: wait) } else { self }
    }

    /// The contract names no codes for an invitation that does not work.
    var aboutInvitation: Problem {
        guard case .refused(let code, let wait) = self else { return self }
        let known = ["EMAIL_TAKEN", "WAIT", "BUSY", "BAD_REQUEST", "INTERNAL"]
        return known.contains(code) ? self : .refused(code: "WRONG_INVITATION", retryAfter: wait)
    }
}
