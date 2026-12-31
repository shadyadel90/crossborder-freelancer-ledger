import Foundation
import Observation

/// One line on its way into the ledger: copied, then confirmed, then locked.
///
/// Confirming asks the server what the entry would do and stores nothing. Locking sends exactly what
/// was confirmed. Changing a field means confirming again, so nobody locks figures they did not see.
/// A correction goes the same way. It starts from the entry and sends only what is different.
@MainActor
@Observable
public final class LineEditor {
    public enum Target: Equatable, Sendable {
        case line(Int, extraction: String)
        case byHand
        /// Puts this entry right.
        case entry(Entry)
    }

    public enum Phase: Equatable, Sendable {
        case editing
        case confirmed(EntryInput, EntryPreview)
        case locked(LockedEntry)
        /// It was the payment of this entry. Nothing was added, and an entry that was being corrected is removed.
        case same(String)
    }

    /// What a published rate is looked for with.
    public struct RateQuestion: Equatable, Sendable {
        let currency: String
        let day: Day
    }

    public enum Field: Sendable { case date, description, direction, amount, currency }

    public let target: Target
    public let homeCurrency: String
    private let proposal: ProposedLine?
    private var pickedDate: Day?
    private var pickedCurrency: String?

    public var date: Day? {
        get { pickedDate }
        set {
            guard newValue != pickedDate else { return }
            pickedDate = newValue
            takeRate()
        }
    }
    public var description: String
    public var direction: Direction?
    public var amount: String
    public var currency: String? {
        get { pickedCurrency }
        set {
            guard newValue != pickedCurrency else { return }
            pickedCurrency = newValue
            takeRate()
        }
    }
    public var rate = ""
    public var rateSource = ""
    /// The day the rate applied. Until the person picks one it follows the date of the entry.
    public var rateDay: Day?
    public var reason = ""

    public var shownRateDay: Day? {
        get { rateDay ?? date }
        set { rateDay = newValue }
    }

    /// The published rate for this currency and day.
    public private(set) var offer: RateOffer?

    public private(set) var phase = Phase.editing
    public private(set) var isBusy = false
    public private(set) var problem: Problem?
    /// The server knows another rate for this currency and day and wants to hear why this one differs.
    public private(set) var needsReason = false
    /// No answer came to a lock. Trying again is safe, because the server knows a line and a key.
    public private(set) var mayBeLocked = false
    /// Entries that count already and look like this payment. The question stays until the person answers it or changes a field.
    public private(set) var alike: [Alike] = []

    /// Entries the person already said are other payments.
    @ObservationIgnored private var others: [String] = []
    /// Stays the same for as long as this screen is open.
    @ObservationIgnored private let key = UUID().uuidString.lowercased()
    /// What was sent when no answer came. If the server has the entry, these are its figures.
    @ObservationIgnored private var unanswered: EntryInput?
    /// The words that stay with an entry when its correction turns out to be a payment that counts already.
    @ObservationIgnored private let sameReason: String
    @ObservationIgnored private let api: LedgerAPI
    @ObservationIgnored private let changed: @MainActor () async -> Void

    init(target: Target, proposal: ProposedLine?, homeCurrency: String, sameReason: String = "", api: LedgerAPI, changed: @escaping @MainActor () async -> Void) {
        (self.target, self.proposal, self.homeCurrency, self.sameReason, self.api, self.changed) = (target, proposal, homeCurrency, sameReason, api, changed)
        pickedDate = proposal?.date.flatMap { Day($0) }
        description = proposal?.description ?? ""
        direction = proposal?.direction
        amount = proposal?.amount ?? ""
        pickedCurrency = proposal?.currency
        guard case .entry(let entry) = target else { return }
        let now = EntryInput(entry)
        pickedDate = now.date.flatMap { Day($0) }
        description = now.description
        direction = now.direction
        amount = now.amount ?? ""
        pickedCurrency = now.currency
        takeRate()
    }

    public var isLine: Bool {
        if case .line = target { true } else { false }
    }

    public var isCorrection: Bool { corrected != nil }

    private var corrected: Entry? {
        if case .entry(let entry) = target { entry } else { nil }
    }

    /// A rate belongs to one currency and one day. The one of the entry comes back with them, and for any other day or currency it is asked for again.
    private func takeRate() {
        offer = nil
        guard let corrected else { return }
        let was = EntryInput(corrected), kept = pickedDate?.text == was.date && pickedCurrency == was.currency ? was.rate : nil
        rate = kept?.rate ?? ""
        rateSource = kept?.source ?? ""
        rateDay = kept.flatMap { Day($0.asOf) }
        reason = kept?.reason ?? ""
        needsReason = kept?.reason != nil
    }

    public var needsRate: Bool { currency.map { $0 != homeCurrency } ?? false }

    /// Missing while no rate has to be found. An entry that keeps its currency and day has one.
    public var rateQuestion: RateQuestion? {
        guard needsRate, let currency, let date else { return nil }
        if let corrected {
            let was = EntryInput(corrected)
            if was.currency == currency, was.date == date.text { return nil }
        }
        return RateQuestion(currency: currency, day: date)
    }

    /// Looks for a published rate while the person can already type. Without one, or without an answer, nothing is said.
    /// One for another day or currency is dropped.
    public func findRate() async {
        guard offer == nil, let asked = rateQuestion else { return }
        let found = try? await api.offer(from: asked.currency, to: homeCurrency, on: asked.day)
        guard let found, Day(found.day) != nil, asked == rateQuestion else { return }
        offer = found
    }

    /// Whether the fields hold what is offered.
    public var holdsOffer: Bool {
        guard let offer else { return false }
        return Typed.number(rate) == offer.rate && Typed.text(rateSource) == offer.name && shownRateDay?.text == offer.day
    }

    /// Fills the three fields. They stay open, and confirming is still to come.
    public func takeOffer() {
        guard phase == .editing, let offer else { return }
        rate = offer.rate
        rateSource = offer.name
        rateDay = Day(offer.day)
    }

    /// Whether a field still holds what the reader copied, which is what the blue ink means.
    public func isCopied(_ field: Field) -> Bool {
        guard let proposal, phase == .editing else { return false }
        return switch field {
        case .date: date != nil && date?.text == proposal.date
        case .description: !description.isEmpty && description == proposal.description
        case .direction: direction != nil && direction == proposal.direction
        case .amount: !amount.isEmpty && amount == proposal.amount
        case .currency: currency != nil && currency == proposal.currency
        }
    }

    public func confirm() async {
        guard !isBusy, phase == .editing else { return }
        let input = written()
        if let corrected, input.fixes(of: corrected) == EntryFixes() {
            problem = .refused(code: "NOTHING_CHANGED", retryAfter: nil)
            return
        }
        await work {
            let preview = try await self.api.preview(input)
            self.phase = .confirmed(input, preview)
        }
    }

    public func change() {
        guard !isBusy, case .confirmed = phase else { return }
        phase = .editing
        problem = nil
        alike = []
    }

    public func lock() async {
        if alike.isEmpty { await save(nil) }
    }

    /// It is the payment of this entry, so nothing is added.
    public func same(as entry: String) async {
        if alike.contains(where: { $0.entryId == entry }) { await save(.same(entry)) }
    }

    /// It is another payment. The answer names every entry the person was shown.
    public func another() async {
        if !alike.isEmpty { await save(.another(others + alike.map(\.entryId).filter { !others.contains($0) })) }
    }

    /// The one way into the ledger. A question without an answer stays here, and nothing is sent again by itself.
    private func save(_ answer: SameAnswer?) async {
        guard !isBusy, case .confirmed(let confirmed, let preview) = phase else { return }
        var input = confirmed
        input.rate?.reason = writtenReason
        input.answer = answer
        let sent = input
        await work {
            do {
                self.phase = try await self.send(sent)
            } catch let failure as APIFailure {
                try await self.settle(failure, after: sent, preview)
            }
            self.mayBeLocked = false
        }
        // After these three the list is older than the ledger, also when nothing was added now.
        let isOld = ["FIRST_SAVED", "ALREADY_CORRECTED", "ALREADY_VOIDED"].contains(problem?.code ?? "")
        switch phase {
        case .locked, .same: await changed()
        case .editing, .confirmed: if isOld { await changed() }
        }
    }

    private func send(_ input: EntryInput) async throws -> Phase {
        var entry: LockedEntry?
        switch target {
        case .line(let line, let extraction): entry = try await api.lock(input, line: line, of: extraction)
        case .byHand: entry = try await api.add(input, key: key)
        case .entry(let old):
            if case .same? = input.answer {
                // The server would remove the old entry although a correction that got no answer already stands in its place.
                if unanswered != nil, try await replacement(of: old) != nil { throw Problem.refused(code: "FIRST_SAVED", retryAfter: nil) }
                try await api.remove(old.entryId, reason: sameReason)
            } else {
                entry = try await api.correct(old.entryId, input.fixes(of: old))
            }
        }
        if case .same(let id)? = input.answer { return .same(id) }
        guard let entry else { throw APIFailure.unreadable }
        return .locked(entry)
    }

    private func settle(_ failure: APIFailure, after input: EntryInput, _ preview: EntryPreview) async throws {
        if let first = unanswered, let refusal = failure.refusal, refusal.status == 409, let there = try await arrived(first, refusal, preview) {
            // The first try arrived. What it did is in the ledger, so nothing else may be shown as saved.
            guard first == input else {
                if isCorrection, case .same = there { throw failure }
                throw Problem.refused(code: "FIRST_SAVED", retryAfter: nil)
            }
            phase = there
        } else if let refusal = failure.refusal, refusal.code == "SAME_PAYMENT", !refusal.entries.isEmpty {
            if case .another(let said)? = input.answer { others = said }
            alike = refusal.entries
            unanswered = nil // the server asks only while nothing is saved
        } else {
            if failure.mayHaveHappened {
                if unanswered == nil { unanswered = input }
            } else if failure.refusal != nil {
                alike = []
            }
            throw failure
        }
    }

    /// Whether a try that got no answer was carried out, and what it did. A line and a key are known to the server. A correction has
    /// no key, so the ledger is asked for the entry that replaced this one.
    private func arrived(_ first: EntryInput, _ refusal: Refusal, _ preview: EntryPreview) async throws -> Phase? {
        if case .same(let id)? = first.answer { return refusal.code == (isCorrection ? "ALREADY_VOIDED" : "ALREADY_DONE") ? .same(id) : nil }
        guard let corrected else {
            return refusal.code == "ALREADY_DONE" ? .locked(LockedEntry(entryId: nil, amount: preview.amount, home: preview.home, rate: preview.rate)) : nil
        }
        guard let made = try await replacement(of: corrected) else { return nil }
        return .locked(LockedEntry(entryId: made.entryId, amount: made.amount, home: made.home, rate: made.fx.rate))
    }

    private func replacement(of old: Entry) async throws -> Entry? {
        var before: String?
        repeat {
            let part = try await api.entries(before: before)
            if let made = part.items.first(where: { $0.correctsEntryId == old.entryId }) { return made }
            before = part.next
        } while before != nil
        return nil
    }

    private func written() -> EntryInput {
        let typed = Typed.number(amount)
        return EntryInput(
            date: date?.text, description: Typed.text(description), direction: direction,
            amount: typed.isEmpty ? nil : typed, currency: currency,
            rate: needsRate ? writtenRate() : nil)
    }

    /// With no rate typed the server says that one is needed, in the same way as for the other fields.
    private func writtenRate() -> Rate? {
        let typed = Typed.number(rate)
        guard !typed.isEmpty, let day = shownRateDay else { return nil }
        return Rate(rate: typed, source: Typed.text(rateSource), asOf: day.text, reason: writtenReason)
    }

    private var writtenReason: String? {
        let text = Typed.text(reason)
        return needsReason && !text.isEmpty ? text : nil
    }

    private func work(_ step: () async throws -> Void) async {
        isBusy = true
        problem = nil
        do {
            try await step()
        } catch {
            problem = Problem(error)
            if problem?.code == "RATE_REASON" { needsReason = true }
            if case .confirmed = phase { mayBeLocked = (error as? APIFailure)?.mayHaveHappened == true }
        }
        isBusy = false
    }
}
