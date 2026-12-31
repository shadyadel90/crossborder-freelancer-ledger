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
    public let suggestions: Loader<SuggestionList>
    public let help: Loader<HelpAnswer>
    public let reminders: ReminderStore
    public let documents: PagedLoader<DocumentSummary>
    public let entries: PagedLoader<Entry>
    public let capture: CaptureStore

    @ObservationIgnored private let api: LedgerAPI
    @ObservationIgnored private let now: @Sendable () -> Date
    @ObservationIgnored private let wording: @MainActor () -> Wording
    @ObservationIgnored private var openPage: PageStore?
    /// Entries that changed here and that the first part of the list may not hold.
    private var changedEntries: [String: Entry] = [:]

    init(
        me: Me, api: LedgerAPI, outbox: any OutboxStore, settings: any AppSettings, bell: any NoticeBell,
        now: @escaping @Sendable () -> Date, wording: @escaping @MainActor () -> Wording
    ) {
        (self.me, self.api, self.now, self.wording) = (me, api, now, wording)
        overview = Loader { try await api.overview() }
        setAside = Loader { try await api.setAside() }
        let dates: Loader<DeadlineList> = Loader { try await api.deadlines() }
        deadlines = dates
        rules = Loader { try await api.rules() }
        suggestions = Loader { try await api.suggestions() }
        help = Loader { try await api.help() }
        reminders = ReminderStore(api: api, dates: dates, settings: settings, bell: bell, wording: wording, now: now)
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

    /// Adds a new entry beside the old one, which stays.
    public func editor(correcting entry: Entry) -> LineEditor {
        LineEditor(target: .entry(entry), proposal: nil, homeCurrency: entry.home.currency, sameReason: wording()(.sameReason), api: api) { [weak self] in
            await self?.entryChanged(entry.entryId)
        }
    }

    /// The entry as it is now. It can have been replaced, removed or checked since it was opened.
    public func latest(_ entry: Entry) -> Entry { entries.items?.first { $0.id == entry.id } ?? changedEntries[entry.id] ?? entry }

    /// For an entry that should not be there. It stays in the list with the reason, and no longer counts.
    public func remove(_ entry: Entry, reason: String) async -> Problem? {
        do {
            try await api.remove(entry.entryId, reason: Typed.text(reason))
        } catch {
            // One that is removed already is what the person asked for, also when the first answer was lost.
            let problem = Problem(error)
            if problem.code != "ALREADY_VOIDED" { return problem }
        }
        await entryChanged(entry.entryId)
        return nil
    }

    public func check(_ entry: Entry, state: Entry.Check.State, note: String) async -> Problem? {
        let text = Typed.text(note), kept = text.isEmpty ? nil : text
        do {
            try await api.check(entry.entryId, state: state, note: kept)
        } catch {
            return Problem(error)
        }
        // The list may be many parts long. The server has just stored these words, so they are shown
        // until the list is loaded again.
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

    /// Out of sight for this tax year.
    public func putAway(_ suggestion: Suggestion) async -> Problem? {
        guard let year = suggestions.value?.taxYear else { return .failed }
        do { try await api.putAway(suggestion.id, taxYear: year) } catch { return Problem(error) }
        if var list = suggestions.value {
            for index in list.suggestions.indices where list.suggestions[index].id == suggestion.id { list.suggestions[index].away = true }
            suggestions.show(list)
        }
        return nil
    }

    /// The question goes to the team and nowhere else. Without a connection it is not kept to be sent later.
    public func ask(_ question: String, language: Language) async -> Problem? {
        do { help.show(try await api.ask(Typed.text(question), language: language)) } catch { return await helpProblem(error) }
        return nil
    }

    /// Lets in the accountant who is on the screen. The code is shown once, and nothing is sent to anyone.
    public func letIn(_ accountant: Accountant) async -> Result<Invitation, Problem> {
        guard var answer = help.value, let request = answer.request else { return .failure(.failed) }
        do {
            let invitation = try await api.letIn(accountant.id, request: request.id)
            answer.request?.state = .accepted
            help.show(answer)
            return .success(invitation)
        } catch {
            return .failure(await helpProblem(error))
        }
    }

    public func decline(_ accountant: Accountant) async -> Problem? {
        guard let request = help.value?.request else { return .failed }
        do { try await api.decline(accountant.id, request: request.id) } catch { return await helpProblem(error) }
        await help.load()
        return nil
    }

    public func closeHelp() async -> Problem? {
        guard var answer = help.value, let request = answer.request else { return .failed }
        do { try await api.closeHelp(request.id) } catch { return await helpProblem(error) }
        answer.request = nil
        help.show(answer)
        return nil
    }

    /// The team works on the same request, so a refusal means that the screen is old.
    private func helpProblem(_ error: any Error) async -> Problem {
        let problem = Problem(error)
        if ["HELP_STEP", "ONE_REQUEST", "NOT_FOUND"].contains(problem.code) { await help.load() }
        return problem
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

    private func entryChanged(_ id: String) async {
        await ledgerChanged()
        if entries.items?.contains(where: { $0.id == id }) != true, let entry = try? await api.entry(id) { changedEntries[id] = entry }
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
