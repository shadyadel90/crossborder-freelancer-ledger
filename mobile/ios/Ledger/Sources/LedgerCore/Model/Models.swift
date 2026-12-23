import Foundation

public enum Country: String, Codable, CaseIterable, Sendable {
    case EG, GB, US

    public var name: Message {
        switch self {
        case .EG: .countryEG
        case .GB: .countryGB
        case .US: .countryUS
        }
    }
}

public enum Direction: String, Codable, CaseIterable, Sendable {
    case into = "in"
    case out

    public var name: Message { self == .into ? .fieldIn : .fieldOut }
}

/// An amount as the server wrote it. It stays text: the phone shows amounts and never adds them.
public struct Money: Codable, Hashable, Sendable {
    public let amount: String
    public let currency: String

    public init(_ amount: String, _ currency: String) {
        self.amount = amount
        self.currency = currency
    }
}

/// The currencies the server knows. The contract does not list them, so a code that is missing here
/// can still arrive from a page, and is shown as it is.
public let currencies = ["AED", "BHD", "EGP", "EUR", "GBP", "JOD", "JPY", "KWD", "SAR", "TND", "USD"]

// MARK: People

public struct Me: Codable, Equatable, Sendable {
    public enum Role: String, Codable, Sendable { case owner, viewer }

    public let email: String
    public let name: String
    public let role: Role
    public let country: Country
    public let region: String
    public let homeCurrency: String

    public init(email: String, name: String, role: Role, country: Country, region: String, homeCurrency: String) {
        (self.email, self.name, self.role) = (email, name, role)
        (self.country, self.region, self.homeCurrency) = (country, region, homeCurrency)
    }
}

/// The answer to signing up, signing in, renewing, recovering and accepting an invitation.
public struct IssuedSession: Codable, Equatable, Sendable {
    public let token: String
    public let expiresAt: String
    public let recoveryCode: String?

    public init(token: String, expiresAt: String, recoveryCode: String? = nil) {
        (self.token, self.expiresAt, self.recoveryCode) = (token, expiresAt, recoveryCode)
    }
}

public struct Invitation: Codable, Equatable, Sendable {
    public let code: String
    public let expiresAt: String
}

// MARK: Pages

public struct DocumentSummary: Codable, Equatable, Identifiable, Sendable {
    public var id: String { documentId }
    public let documentId: String
    public let fileName: String
    public let mediaType: String
    public let uploadedAt: String
    public let deleted: Bool
    /// Nothing before the first reading, and 0 when a reading found no line.
    public let lines: Int?
    public let done: Int?
}

public enum PageState: Equatable, Sendable {
    case unread, unreadable, waiting, locked

    public var name: Message {
        switch self {
        case .unread: .docsToread
        case .unreadable: .docsNothing
        case .waiting: .docsWaiting
        case .locked: .docsLocked
        }
    }
}

extension DocumentSummary {
    public var state: PageState {
        guard let lines else { return .unread }
        if lines == 0 { return .unreadable }
        return (done ?? 0) >= lines ? .locked : .waiting
    }
}

public func kindOfPage(mediaType: String) -> Message {
    switch mediaType {
    case "text/csv": .kindCsv
    case "application/pdf": .kindPdf
    default: .kindPhoto
    }
}

/// What a reader copied from a page. Any part it could not settle is missing.
public struct ProposedLine: Codable, Equatable, Sendable {
    public let date: String?
    public let description: String
    public let direction: Direction?
    public let amount: String?
    public let currency: String?
    /// Set once the line is in the ledger.
    public let entryId: String?

    public init(date: String?, description: String, direction: Direction?, amount: String?, currency: String?, entryId: String? = nil) {
        (self.date, self.description, self.direction) = (date, description, direction)
        (self.amount, self.currency, self.entryId) = (amount, currency, entryId)
    }
}

public struct TraceStep: Codable, Equatable, Sendable {
    public let stage: String
    public let status: String
    public let summary: String
}

public struct Reading: Codable, Equatable, Sendable {
    public let extractionId: String
    public let provider: String
    public let mode: String
    public let flags: [String]
    public let lines: [ProposedLine]
    public let text: String
    public let trace: [TraceStep]
}

public struct DocumentDetail: Codable, Equatable, Sendable {
    public let documentId: String
    public let fileName: String
    public let mediaType: String
    public let uploadedAt: String
    public let deleteAfter: String
    public let deleted: Bool
    public let pages: Int
    public let reading: Reading?
}

public enum PageContent: Equatable, Sendable {
    case picture(Data)
    case text(String)
}

/// Where an upload ended up. `alreadyThere` means the server had these bytes before.
public struct Delivery: Equatable, Sendable {
    public let documentId: String?
    public let alreadyThere: Bool

    public init(documentId: String?, alreadyThere: Bool) {
        (self.documentId, self.alreadyThere) = (documentId, alreadyThere)
    }
}

// MARK: The ledger

public struct Rate: Encodable, Equatable, Sendable {
    public var rate: String
    public var source: String
    public var asOf: String
    /// Sent only after the server asked for one.
    public var reason: String?

    public init(rate: String, source: String, asOf: String, reason: String? = nil) {
        (self.rate, self.source, self.asOf, self.reason) = (rate, source, asOf, reason)
    }
}

/// The five fields as a person confirmed them, with a rate when the currency is not the home one.
public struct EntryInput: Encodable, Equatable, Sendable {
    public var date: String?
    public var description: String
    public var direction: Direction?
    public var amount: String?
    public var currency: String?
    public var rate: Rate?
    /// Only for an entry typed by hand. See `LedgerAPI.add`.
    var key: String?

    public init(date: String?, description: String, direction: Direction?, amount: String?, currency: String?, rate: Rate? = nil) {
        (self.date, self.description, self.direction) = (date, description, direction)
        (self.amount, self.currency, self.rate) = (amount, currency, rate)
    }

    private enum CodingKeys: String, CodingKey { case date, description, direction, amount, currency, rate, key }

    /// The server wants all five fields every time, so a blank one is sent as null and not left out.
    public func encode(to encoder: any Encoder) throws {
        var fields = encoder.container(keyedBy: CodingKeys.self)
        try fields.encode(date, forKey: .date)
        try fields.encode(description, forKey: .description)
        try fields.encode(direction, forKey: .direction)
        try fields.encode(amount, forKey: .amount)
        try fields.encode(currency, forKey: .currency)
        try fields.encodeIfPresent(rate, forKey: .rate)
        try fields.encodeIfPresent(key, forKey: .key)
    }
}

public struct EntryPreview: Codable, Equatable, Sendable {
    public let amount: Money
    public let home: Money
    public let rate: String
    public let taxYear: Int
    public let setAside: Money
    public let change: Money
}

public struct LockedEntry: Codable, Equatable, Sendable {
    /// Unknown when the answer was lost and only a second try showed that the entry is there.
    public let entryId: String?
    public let amount: Money
    public let home: Money
    public let rate: String
}

public struct Entry: Codable, Hashable, Identifiable, Sendable {
    public struct Exchange: Codable, Hashable, Sendable {
        public let rate: String
        public let source: String
        public let isSample: Bool
        public let asOf: String
        public let capturedAt: String
        public let reason: String?
    }

    /// What an accountant left on an entry. It changes nothing in the ledger.
    public struct Check: Codable, Hashable, Sendable {
        public enum State: String, Codable, CaseIterable, Sendable {
            case checked, question
            public var name: Message { self == .checked ? .checkChecked : .checkQuestion }
        }
        public let state: State
        public let note: String?
        /// Missing once that person has left. The check stays.
        public let by: String?
        public let at: String

        public init(state: State, note: String?, by: String?, at: String) {
            (self.state, self.note, self.by, self.at) = (state, note, by, at)
        }
    }

    public var id: String { entryId }
    public let entryId: String
    public let date: String
    public let description: String
    public let direction: Direction
    public let correctsEntryId: String?
    public let replaced: Bool
    public let lockedAt: String
    public let confirmedAt: String
    public let readBy: String?
    public let amount: Money
    public let home: Money
    public let fx: Exchange
    public var check: Check?

    public var isHomeCurrency: Bool { amount.currency == home.currency }
}

// MARK: Figures

public struct SetAside: Codable, Equatable, Sendable {
    public struct Pack: Codable, Equatable, Sendable {
        public let id: String
        public let version: String
    }
    public struct Band: Codable, Equatable, Sendable {
        public let from: String
        public let to: String?
        public let inBand: String
        public let basisPoints: Int
    }
    public struct Bucket: Codable, Equatable, Identifiable, Sendable {
        public let id: String
        public let labelKey: String
        public let amount: String
        public let bands: [Band]
    }

    public let pack: Pack
    public let taxYear: Int
    public let currency: String
    /// How many locked entries the figures count.
    public let entries: Int
    public let receipts: String
    public let expenses: String
    public let profit: String
    public let setAside: String
    public let yours: String
    public let buckets: [Bucket]
}

public struct Deadline: Codable, Equatable, Identifiable, Sendable {
    public struct Source: Codable, Equatable, Sendable {
        public let title: String
        public let publisher: String
        public let url: String
        public let checkedOn: String
    }

    /// The same rule comes back every tax year, so its name alone is not enough.
    public var id: String { "\(labelKey) \(date)" }
    public let labelKey: String
    public let taxYear: Int
    public let date: String
    public let movedFrom: String?
    public let appliesWhen: String
    public let source: Source
}

public struct DeadlineList: Codable, Equatable, Sendable {
    public let today: String
    public let deadlines: [Deadline]
}

public struct Overview: Codable, Equatable, Sendable {
    public struct WaitingLine: Codable, Equatable, Identifiable, Sendable {
        public var id: String { "\(extractionId) \(line)" }
        public let documentId: String
        public let extractionId: String
        public let line: Int
        public let fields: ProposedLine
    }
    public struct Waiting: Codable, Equatable, Sendable {
        public let count: Int
        public let lines: [WaitingLine]
    }
    public struct Pages: Codable, Equatable, Sendable {
        public let unread: Int
        public let unreadable: Int
    }
    public struct IncomeRow: Codable, Equatable, Identifiable, Sendable {
        public var id: String { currency }
        public let currency: String
        public let original: String
        public let home: String
        /// One amount for each of `months`, in the home currency.
        public let byMonth: [String]
        /// How many unconfirmed lines each month has. Their amounts are not in any figure.
        public let waiting: [Int]
    }
    public struct Income: Codable, Equatable, Sendable {
        public let months: [String]
        public let rows: [IncomeRow]
    }
    public struct Conversion: Codable, Equatable, Identifiable, Sendable {
        public var id: String { entryId }
        public let entryId: String
        public let date: String
        public let direction: Direction
        public let amount: Money
        public let home: Money
        public let rate: String
        public let source: String
    }

    public let today: String
    public let setAside: SetAside
    public let waiting: Waiting
    public let pages: Pages
    /// Entries an accountant asked about.
    public let questions: Int
    public let deadlines: [Deadline]
    public let income: Income
    public let conversions: [Conversion]
}

extension String {
    /// Whether an amount is anything but zero. It looks at the digits and does not make a number.
    public var isSomeMoney: Bool { contains { ("1"..."9").contains($0) } }
}
