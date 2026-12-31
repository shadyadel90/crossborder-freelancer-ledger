import Foundation

/// The code of a country, as the server writes it. The server knows which ones there are, and the phone knows their names.
public struct Country: Codable, Hashable, Sendable {
    public let code: String

    public init(_ code: String) { self.code = code }
    public init(from decoder: any Decoder) throws { code = try decoder.singleValueContainer().decode(String.self) }
    public func encode(to encoder: any Encoder) throws {
        var value = encoder.singleValueContainer()
        try value.encode(code)
    }

    public static let EG = Country("EG"), GB = Country("GB"), US = Country("US")
}

/// A country as the server lists it: its currency, and how far its rules are.
public struct Place: Codable, Equatable, Sendable {
    public let code: Country
    public let currency: String
    /// `official`, `estimate` or `basic`. A newer server may send another word.
    public let level: String
}

/// Text of a rule file, in both languages.
public struct Both: Codable, Equatable, Sendable {
    public let en: String
    public let ar: String

    public init(en: String, ar: String) { (self.en, self.ar) = (en, ar) }
}

/// The day a tax year starts on. One that crosses January is written with both years.
public struct YearStart: Codable, Equatable, Sendable {
    public let month: Int
    public let day: Int

    public init(month: Int, day: Int) { (self.month, self.day) = (month, day) }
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

/// A published rate for a currency and a day. It is shown, and only a press uses it.
public struct RateOffer: Decodable, Equatable, Sendable {
    public enum Source: String, Decodable, Sendable {
        case ecb, treasury

        public var name: Message { self == .ecb ? .offerEcb : .offerTreasury }
    }

    public let rate: String
    public let source: Source
    /// Goes into the ledger as the source of the rate.
    public let name: String
    /// Goes into the ledger as the day of the rate.
    public let day: String
    /// It can be weeks old.
    public let quarterly: Bool
    /// The third currency it was worked out with.
    public let through: String?
}

/// What a person answered when the server asked whether two payments are one.
public enum SameAnswer: Equatable, Sendable {
    case same(String)
    /// Every entry the person was shown.
    case another([String])
}

/// An entry that counts already and looks like the payment that was sent.
public struct Alike: Decodable, Equatable, Identifiable, Sendable {
    public struct Source: Decodable, Equatable, Sendable { public let fileName: String? }

    public var id: String { entryId }
    public let entryId: String
    public let date: String
    public let description: String
    public let direction: Direction
    public let amount: Money
    /// Missing for one typed by hand.
    public let page: Source?
}

/// What is different from an entry. The rest is left out, and the server keeps it.
public struct EntryFixes: Encodable, Equatable, Sendable {
    public var date: String?
    public var description: String?
    public var direction: Direction?
    public var amount: String?
    public var currency: String?
    public var rate: Rate?
    public var notSameAs: [String]?

    public init() {}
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
    /// Only after the server asked. A correction sends it in another way, see `fixes`.
    var answer: SameAnswer?

    public init(date: String?, description: String, direction: Direction?, amount: String?, currency: String?, rate: Rate? = nil) {
        (self.date, self.description, self.direction) = (date, description, direction)
        (self.amount, self.currency, self.rate) = (amount, currency, rate)
    }

    /// The values that an entry has now.
    public init(_ entry: Entry) {
        let fx = entry.fx
        self.init(date: Day(String(entry.date.prefix(10)))?.text, description: entry.description, direction: entry.direction, amount: entry.amount.amount, currency: entry.amount.currency,
                  rate: entry.isHomeCurrency ? nil : Rate(rate: fx.rate, source: fx.source, asOf: String(fx.asOf.prefix(10)), reason: fx.reason))
    }

    /// The rate goes along when it, the day or the currency is another one. Otherwise the server keeps the first one.
    public func fixes(of entry: Entry) -> EntryFixes {
        let was = EntryInput(entry)
        var fixes = EntryFixes()
        if date != was.date { fixes.date = date }
        if description != was.description { fixes.description = description }
        if direction != was.direction { fixes.direction = direction }
        if amount != was.amount { fixes.amount = amount }
        if currency != was.currency { fixes.currency = currency }
        if rate != was.rate || date != was.date || currency != was.currency { fixes.rate = rate }
        if case .another(let entries)? = answer { fixes.notSameAs = entries }
        return fixes
    }

    private enum CodingKeys: String, CodingKey { case date, description, direction, amount, currency, rate, key, sameAs, notSameAs }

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
        switch answer {
        case .same(let entry)?: try fields.encode(entry, forKey: .sameAs)
        case .another(let entries)?: try fields.encode(entries, forKey: .notSameAs)
        case nil: break
        }
    }
}

public struct EntryPreview: Codable, Equatable, Sendable {
    public let amount: Money
    public let home: Money
    public let rate: String
    public let taxYear: Int
    public let setAside: Money?
    public let change: Money?
    public let level: String?
    /// False when there is no tax figure. The two amounts then mean nothing. An older server always has one.
    public let figure: Bool?

    public var hasFigure: Bool { figure ?? true }
}

public struct LockedEntry: Codable, Equatable, Sendable {
    /// Unknown when the answer was lost and only a second try showed that the entry is there.
    public let entryId: String?
    /// The figures are missing when it was a payment that counts already.
    public let amount: Money?
    public let home: Money?
    public let rate: String?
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

    /// Why an entry no longer counts, and who said so.
    public struct Voided: Codable, Hashable, Sendable {
        public let reason: String
        public let by: String?
        public let at: String
    }

    public var id: String { entryId }
    public let entryId: String
    public let date: String
    public let description: String
    public let direction: Direction
    public let correctsEntryId: String?
    /// Also true for an entry that was removed. It no longer counts.
    public let replaced: Bool
    public let voided: Voided?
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
        /// From before the server sent `name`.
        public let labelKey: String
        public let name: Both?
        public let amount: String
        public let bands: [Band]
    }

    /// One of the ways a country has to count the tax.
    public struct Scheme: Codable, Equatable, Identifiable, Sendable {
        public let id: String
        public let name: Both
        public let when: Both?
    }
    /// What the last entry was made with, when the rules changed since. The amount is missing when it cannot be worked out any more.
    public struct Was: Codable, Equatable, Sendable {
        public let version: String
        public let setAside: String?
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
    /// False when there is no tax figure. `setAside` is then a zero that means nothing, and no screen may show it.
    public let figure: Bool
    /// `NO_RULES`, `CLOSED` or `CHOOSE`.
    public let why: String?
    /// `official`, `estimate` or `basic`. Nothing from a server that does not know levels yet.
    public let level: String?
    public let taxYearStart: YearStart?
    /// The year of the rules, when it is not `taxYear`.
    public let borrowed: Int?
    public let readOn: String?
    public let scheme: String?
    public let schemes: [Scheme]
    /// The person's own percentage, in hundredths of a percent.
    public let own: Int?
    public let notCounted: [Both]
    public let was: Was?

    /// A server that knows levels also takes a choice.
    public var canChoose: Bool { level != nil }

    private enum CodingKeys: String, CodingKey {
        case pack, taxYear, currency, entries, receipts, expenses, profit, setAside, yours, buckets
        case figure, why, level, taxYearStart, borrowed, readOn, scheme, schemes, own, notCounted, was
    }

    /// An older server leaves out everything after the parts.
    public init(from decoder: any Decoder) throws {
        let all = try decoder.container(keyedBy: CodingKeys.self)
        pack = try all.decode(Pack.self, forKey: .pack)
        taxYear = try all.decode(Int.self, forKey: .taxYear)
        currency = try all.decode(String.self, forKey: .currency)
        entries = try all.decode(Int.self, forKey: .entries)
        receipts = try all.decode(String.self, forKey: .receipts)
        expenses = try all.decode(String.self, forKey: .expenses)
        profit = try all.decode(String.self, forKey: .profit)
        setAside = try all.decode(String.self, forKey: .setAside)
        yours = try all.decode(String.self, forKey: .yours)
        buckets = try all.decodeIfPresent([Bucket].self, forKey: .buckets) ?? []
        figure = try all.decodeIfPresent(Bool.self, forKey: .figure) ?? true
        why = try all.decodeIfPresent(String.self, forKey: .why)
        level = try all.decodeIfPresent(String.self, forKey: .level)
        taxYearStart = try all.decodeIfPresent(YearStart.self, forKey: .taxYearStart)
        borrowed = try all.decodeIfPresent(Int.self, forKey: .borrowed)
        readOn = try all.decodeIfPresent(String.self, forKey: .readOn)
        scheme = try all.decodeIfPresent(String.self, forKey: .scheme)
        schemes = try all.decodeIfPresent([Scheme].self, forKey: .schemes) ?? []
        own = try all.decodeIfPresent(Int.self, forKey: .own)
        notCounted = try all.decodeIfPresent([Both].self, forKey: .notCounted) ?? []
        was = try all.decodeIfPresent(Was.self, forKey: .was)
    }
}

/// A page that a rule or a date was read from.
public struct RuleSource: Codable, Equatable, Sendable {
    public let title: String
    public let publisher: String
    public let url: String
    public let checkedOn: String
    public let supports: String?
}

/// The part of a rule file that a screen shows as it is.
public struct RuleNotes: Codable, Equatable, Sendable {
    public let sources: [RuleSource]
    public let open: [Both]
    /// Nothing from an older server.
    public let version: String?
    public let signed: Signature?
}

/// How a person wants the tax of a year to be counted.
public enum TaxWay: Equatable, Sendable {
    case scheme(String)
    /// As it was typed. The server says whether it is a percentage.
    case percent(String)
    /// Back to the first way of the country.
    case usual
}

public struct Deadline: Codable, Equatable, Identifiable, Sendable {
    /// The same rule comes back every tax year, so its name alone is not enough.
    public var id: String { "\(rule ?? labelKey) \(taxYear) \(date)" }
    public let rule: String?
    /// From before the server sent `name`.
    public let labelKey: String
    public let name: Both?
    public let when: Both?
    public let taxYear: Int
    public let date: String
    public let movedFrom: String?
    /// The same as `when`, in English only.
    public let appliesWhen: String?
    /// `unconfirmed` when the source speaks of an earlier year.
    public let confidence: String?
    public let source: RuleSource

    private enum CodingKeys: String, CodingKey {
        case rule = "id"
        case labelKey, name, when, taxYear, date, movedFrom, appliesWhen, confidence, source
    }
}

public struct DeadlineList: Codable, Equatable, Sendable {
    public let today: String
    public let level: String?
    public let taxYearStart: YearStart?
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
