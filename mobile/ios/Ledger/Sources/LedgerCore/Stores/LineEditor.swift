import Foundation
import Observation

/// One line on its way into the ledger: copied, then confirmed, then locked.
///
/// Confirming asks the server what the entry would do and stores nothing. Locking sends exactly what
/// was confirmed. Changing a field means confirming again, so nobody locks figures they did not see.
@MainActor
@Observable
public final class LineEditor {
    public enum Target: Equatable, Sendable {
        case line(Int, extraction: String)
        case byHand
    }

    public enum Phase: Equatable, Sendable {
        case editing
        case confirmed(EntryInput, EntryPreview)
        case locked(LockedEntry)
    }

    public enum Field: Sendable { case date, description, direction, amount, currency }

    public let target: Target
    public let homeCurrency: String
    private let proposal: ProposedLine?

    public var date: Day?
    public var description: String
    public var direction: Direction?
    public var amount: String
    public var currency: String?
    public var rate = ""
    public var rateSource = ""
    /// The day the rate applied. Until the person picks one it follows the date of the entry.
    public var rateDay: Day?
    public var reason = ""

    public var shownRateDay: Day? {
        get { rateDay ?? date }
        set { rateDay = newValue }
    }

    public private(set) var phase = Phase.editing
    public private(set) var isBusy = false
    public private(set) var problem: Problem?
    /// The server knows another rate for this currency and day and wants to hear why this one differs.
    public private(set) var needsReason = false
    /// No answer came to a lock. Trying again is safe, because the server knows a line and a key.
    public private(set) var mayBeLocked = false

    /// Stays the same for as long as this screen is open.
    @ObservationIgnored private let key = UUID().uuidString.lowercased()
    /// What was sent when no answer came. If the server has the entry, these are its figures.
    @ObservationIgnored private var unanswered: (input: EntryInput, preview: EntryPreview)?
    @ObservationIgnored private let api: LedgerAPI
    @ObservationIgnored private let changed: @MainActor () async -> Void

    init(target: Target, proposal: ProposedLine?, homeCurrency: String, api: LedgerAPI, changed: @escaping @MainActor () async -> Void) {
        (self.target, self.proposal, self.homeCurrency, self.api, self.changed) = (target, proposal, homeCurrency, api, changed)
        date = proposal?.date.flatMap { Day($0) }
        description = proposal?.description ?? ""
        direction = proposal?.direction
        amount = proposal?.amount ?? ""
        currency = proposal?.currency
    }

    public var needsRate: Bool { currency.map { $0 != homeCurrency } ?? false }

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
        await work {
            let preview = try await self.api.preview(input)
            self.phase = .confirmed(input, preview)
        }
    }

    public func change() {
        guard !isBusy, case .confirmed = phase else { return }
        phase = .editing
        problem = nil
    }

    public func lock() async {
        guard !isBusy, case .confirmed(var input, let preview) = phase else { return }
        input.rate?.reason = writtenReason
        let api = api, target = target, key = key
        await work {
            do {
                let entry = switch target {
                case .line(let line, let extraction): try await api.lock(input, line: line, of: extraction)
                case .byHand: try await api.add(input, key: key)
                }
                self.phase = .locked(entry)
            } catch APIFailure.refused(let refusal) where refusal.code == "ALREADY_DONE" && self.unanswered != nil {
                // The first try arrived. Its figures are in the ledger, so nothing else may be shown as saved.
                guard self.unanswered?.input == input else { throw Problem.refused(code: "FIRST_SAVED", retryAfter: nil) }
                self.phase = .locked(LockedEntry(entryId: nil, amount: preview.amount, home: preview.home, rate: preview.rate))
            } catch {
                if self.unanswered == nil, (error as? APIFailure)?.mayHaveHappened == true { self.unanswered = (input, preview) }
                throw error
            }
            self.mayBeLocked = false
        }
        if case .locked = phase { await changed() }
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
