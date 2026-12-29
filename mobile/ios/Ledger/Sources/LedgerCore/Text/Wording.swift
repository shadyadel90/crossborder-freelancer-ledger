import Foundation

public enum Language: String, Codable, CaseIterable, Sendable {
    case english = "en"
    case arabic = "ar"

    public var isRightToLeft: Bool { self == .arabic }
    /// The language's own name, so a person who cannot read the current one finds theirs.
    public var ownName: String { self == .english ? "English" : "العربية" }

    public static func preferred(from tags: [String]) -> Language {
        for tag in tags {
            if tag.hasPrefix("ar") { return .arabic }
            if tag.hasPrefix("en") { return .english }
        }
        return .english
    }
}

/// Marks that keep a run of text in its own direction. Without them an amount next to Arabic
/// words can show its minus sign or its currency code on the wrong side.
public enum Isolate {
    /// For amounts, codes, rates and file names.
    public static func leftToRight(_ text: String) -> String { "\u{2066}\(text)\u{2069}" }
    /// For names and descriptions, whose language is not known.
    public static func natural(_ text: String) -> String { "\u{2068}\(text)\u{2069}" }
}

/// The app's sentences, dates and amounts in one language.
public struct Wording: Sendable, Equatable {
    public let language: Language
    public let country: Country?

    public init(_ language: Language, country: Country? = nil) {
        self.language = language
        self.country = country
    }

    public func callAsFunction(_ message: Message, _ values: [String: String] = [:]) -> String {
        let words = language == .arabic ? message.words.ar : message.words.en
        // One pass, so a value that contains braces is never read as a placeholder.
        return words.replacing(#/\{(\w+)\}/#) { match in values[String(match.1)] ?? String(match.0) }
    }

    /// Text for a key that came from the server, such as `bucket.gb.income`. A key from a newer
    /// server is shown as it is.
    public func label(_ key: String) -> String {
        Message(rawValue: key).map { self($0) } ?? key
    }

    public func ruleNote(_ english: String) -> String {
        language == .arabic ? ruleNotesInArabic[english] ?? english : english
    }

    public func both(_ text: Both) -> String { language == .arabic ? text.ar : text.en }

    /// A name from the rules, or the words for its key when an older server sent only that.
    public func named(_ name: Both?, _ key: String) -> String { name.map { both($0) } ?? label(key) }

    /// Whom a date is for. An older server says it in English only.
    public func whom(_ deadline: Deadline) -> String { deadline.when.map { both($0) } ?? ruleNote(deadline.appliesWhen ?? "") }

    // MARK: Countries

    /// The phone's own name for a country, in the language of the app.
    public func name(of country: Country) -> String { Self.name(of: country, in: locale) }

    private static func name(of country: Country, in locale: Locale) -> String {
        guard country.code.count == 2, let name = locale.localizedString(forRegionCode: country.code), !name.isEmpty else { return country.code }
        return name
    }

    /// How far the rules of a country are. A level from a newer server has no words here, and says nothing.
    public func level(_ level: String) -> String { Message(rawValue: "pick.\(level)").map { self($0) } ?? "" }

    /// Every country by its name, in the order of the language.
    public func places(_ all: [Place]) -> [NamedPlace] {
        let here = locale, other = Locale(identifier: language == .arabic ? "en" : "ar")
        return all.map { place in
            let name = Self.name(of: place.code, in: here)
            return NamedPlace(place: place, name: name, keys: [Self.plain(name), Self.plain(Self.name(of: place.code, in: other))])
        }
        .sorted { $0.name.compare($1.name, locale: here) == .orderedAscending }
    }

    /// By name in either language, without its accents, or by the whole code.
    public static func find(_ typed: String, in all: [NamedPlace]) -> [NamedPlace] {
        let text = plain(typed)
        if text.isEmpty { return all }
        return all.filter { place in place.keys.contains { $0.contains(text) } || place.id.lowercased() == text }
    }

    private static func plain(_ text: String) -> String {
        var result = ""
        for scalar in Typed.text(text).decomposedStringWithCanonicalMapping.unicodeScalars where scalar.properties.generalCategory != .nonspacingMark {
            result.unicodeScalars.append(scalar)
        }
        return result.lowercased()
    }

    // MARK: How a figure came about

    /// The one quiet line in place of a figure, and the words of the way out of it.
    public func why(_ figures: SetAside) -> (line: Message, way: Message) {
        switch figures.why {
        case "CHOOSE": (.taxWhich, .taxWhichGo)
        case "CLOSED": (.taxClosed, .taxClosedGo)
        default: (.taxNone, .taxNoneGo)
        }
    }

    /// How sure the figure is, and what it does not say by itself.
    public func levelLines(_ figures: SetAside) -> [String] {
        var lines: [String] = []
        let start = figures.taxYearStart
        if figures.figure, figures.own == nil {
            if figures.level == "official", let day = figures.readOn { lines.append(self(.levelOfficial, ["date": date(day)])) }
            if figures.level == "estimate" { lines.append(self(.levelEstimate)) }
        }
        if let borrowed = figures.borrowed, figures.own == nil {
            lines.append(self(.taxBorrowed, ["year": taxYear(borrowed, from: start), "asked": taxYear(figures.taxYear, from: start)]))
        }
        if figures.level == "basic" { lines.append(self(.taxGrouping)) }
        if let was = figures.was {
            lines.append(was.setAside.map { self(.taxWas, ["amount": amount($0, figures.currency)]) } ?? self(.taxWasGone))
        }
        return lines
    }

    public var comma: String { language == .arabic ? "، " : ", " }

    // MARK: Amounts

    /// `sign` marks money that went out. It comes from the entry's direction, not from a sum.
    public func amount(_ money: Money, out sign: Bool = false) -> String {
        amount(money.amount, money.currency, out: sign)
    }

    public func amount(_ amount: String, _ currency: String, out sign: Bool = false) -> String {
        Isolate.leftToRight("\(sign ? "\u{2212}" : "")\(Self.grouped(amount)) \(currency)")
    }

    /// Puts commas between thousands. It works on the text, so the amount never becomes a number
    /// and cannot lose a digit. Anything that is not a plain amount comes back unchanged.
    public static func grouped(_ amount: String) -> String {
        guard let match = amount.wholeMatch(of: #/(-?)([0-9]+)(\.[0-9]+)?/#) else { return amount }
        let digits = Array(String(match.2))
        var whole = ""
        for (index, digit) in digits.enumerated() {
            if index > 0, (digits.count - index).isMultiple(of: 3) { whole.append(",") }
            whole.append(digit)
        }
        return "\(match.1.isEmpty ? "" : "\u{2212}")\(whole)\(match.3.map { String($0) } ?? "")"
    }

    /// A rate in hundredths of a percent, as the server sends it: 1700 is 17%.
    public static func percent(basisPoints: Int) -> String {
        let (whole, rest) = basisPoints.quotientAndRemainder(dividingBy: 100)
        guard rest != 0 else { return "\(whole)%" }
        let decimals = rest < 10 ? "0\(rest)" : rest.isMultiple(of: 10) ? "\(rest / 10)" : "\(rest)"
        return "\(whole).\(decimals)%"
    }

    // MARK: Dates

    public var locale: Locale {
        switch language {
        case .arabic:
            // Western digits on purpose: amounts, codes and file content beside a date use them.
            var parts = Locale.Components(identifier: "ar_EG")
            parts.numberingSystem = Locale.NumberingSystem("latn")
            return Locale(components: parts)
        case .english:
            return Locale(identifier: country == .US ? "en_US" : "en_GB")
        }
    }

    /// A date such as `2026-11-02`, or a UTC time that starts with one. Other text is shown as it is.
    public func date(_ text: String) -> String {
        guard let day = Day(String(text.prefix(10))) else { return Isolate.leftToRight(text) }
        return day.start.formatted(style(.dateTime.day().month(.abbreviated).year(), zone: .gmt))
    }

    public func month(_ text: String) -> String {
        guard let day = Day(text) else { return Isolate.leftToRight(text) }
        return day.start.formatted(style(.dateTime.month(.wide).year(), zone: .gmt))
    }

    /// A UTC time from the server, on this phone's clock.
    public func time(_ text: String, zone: TimeZone = .current) -> String {
        guard let instant = Instant.date(from: text) else { return Isolate.leftToRight(text) }
        return time(instant, zone: zone)
    }

    public func time(_ instant: Date, zone: TimeZone = .current) -> String {
        instant.formatted(style(.dateTime.day().month(.abbreviated).year().hour().minute(), zone: zone))
    }

    private func style(_ format: Date.FormatStyle, zone: TimeZone) -> Date.FormatStyle {
        var style = format.locale(locale)
        style.timeZone = zone
        style.calendar = Calendar(identifier: .gregorian)
        return style
    }

    public func daysLeft(from today: String, to date: String) -> String? {
        guard let from = Day(today), let to = Day(date) else { return nil }
        let count = from.days(until: to)
        let message: Message = switch count {
        case 0: .calToday
        case 1: .calDaysOne
        case 2 where language == .arabic: .calDaysTwo
        case _ where language == .arabic && (3...10).contains(count % 100): .calDaysFew
        default: .calDaysOther
        }
        return self(message, ["n": String(count)])
    }

    /// A number of days before a date, as a choice.
    public func days(_ count: Int) -> String {
        let message: Message = switch count {
        case 1: .remDOne
        case _ where language == .arabic && (3...10).contains(count % 100): .remDFew
        default: .remDOther
        }
        return self(message, ["n": String(count)])
    }

    /// Codes such as `ar`, by the phone's own names.
    public func languages(_ codes: [String]) -> String {
        codes.map { locale.localizedString(forLanguageCode: $0) ?? $0 }.joined(separator: comma)
    }

    /// The accountant who signed this version of the rules.
    public func signed(_ signature: Signature, version: String) -> String {
        self(.tipSigned, ["name": Isolate.natural(signature.name), "licence": Isolate.leftToRight(signature.licence), "date": date(signature.on), "version": Isolate.leftToRight(version)])
    }

    /// A year that crosses January is written with both years. An older server does not say when it starts, and then only the UK year does.
    public func taxYear(_ year: Int, from start: YearStart? = nil) -> String {
        let crosses = start.map { $0.month != 1 } ?? (country == .GB)
        guard crosses else { return String(year) }
        let end = String(year + 1).suffix(2)
        return Isolate.leftToRight("\(year)/\(end)")
    }
}

/// A country with its name, as a list shows it.
public struct NamedPlace: Identifiable, Equatable, Sendable {
    public var id: String { place.code.code }
    public let place: Place
    public let name: String
    /// What a search looks at.
    let keys: [String]
}

public let disclaimer = "Estimates only. NOT licensed tax, legal, or accounting advice. Verify every rule pack with a licensed accountant in your jurisdiction."
