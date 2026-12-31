import Foundation

/// A date on the calendar with no time and no zone, as the server writes it: `2026-11-02`.
public struct Day: Hashable, Sendable, Comparable {
    public let text: String
    private let year: Int, month: Int, day: Int

    /// Nothing for text that is not a real date, such as `2026-02-30`.
    public init?(_ text: String) {
        guard let match = text.wholeMatch(of: #/([0-9]{4})-([0-9]{2})-([0-9]{2})/#),
              let year = Int(match.1), let month = Int(match.2), let day = Int(match.3),
              DateComponents(calendar: Self.utc, year: year, month: month, day: day).isValidDate
        else { return nil }
        (self.text, self.year, self.month, self.day) = (text, year, month, day)
    }

    /// The day a clock in `zone` shows at this moment.
    public init(_ moment: Date, in zone: TimeZone) {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = zone
        let parts = calendar.dateComponents([.year, .month, .day], from: moment)
        (year, month, day) = (parts.year ?? 1970, parts.month ?? 1, parts.day ?? 1)
        text = "\(Self.padded(year, 4))-\(Self.padded(month, 2))-\(Self.padded(day, 2))"
    }

    private static func padded(_ number: Int, _ width: Int) -> String {
        let digits = String(number)
        return String(repeating: "0", count: max(0, width - digits.count)) + digits
    }

    private static let utc: Calendar = {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = .gmt
        return calendar
    }()

    /// Midnight in UTC, for formatting and counting days.
    public var start: Date {
        Self.utc.date(from: DateComponents(year: year, month: month, day: day)) ?? .distantPast
    }

    /// Noon in `zone`, for a date picker. Midnight does not exist on every day in every country.
    public func noon(in zone: TimeZone) -> Date {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = zone
        return calendar.date(from: DateComponents(year: year, month: month, day: day, hour: 12)) ?? start
    }

    /// The same day, some days later or earlier.
    public func adding(_ days: Int) -> Day {
        Day(Self.utc.date(byAdding: .day, value: days, to: start) ?? start, in: .gmt)
    }

    /// An hour of this day with no zone, for a clock that travels with the person.
    /// It names its calendar, because a phone can count its years another way.
    public func clock(hour: Int) -> DateComponents {
        DateComponents(calendar: Calendar(identifier: .gregorian), year: year, month: month, day: day, hour: hour, minute: 0)
    }

    public func moment(hour: Int, in zone: TimeZone) -> Date {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = zone
        return calendar.date(from: DateComponents(year: year, month: month, day: day, hour: hour)) ?? start
    }

    public func days(until other: Day) -> Int {
        Self.utc.dateComponents([.day], from: start, to: other.start).day ?? 0
    }

    public static func < (left: Day, right: Day) -> Bool { left.text < right.text }
}

/// Times from the server are UTC in ISO form, with or without a fraction of a second.
public enum Instant {
    public static func date(from text: String) -> Date? {
        (try? Date(text, strategy: Date.ISO8601FormatStyle(includingFractionalSeconds: true)))
            ?? (try? Date(text, strategy: Date.ISO8601FormatStyle()))
    }

    public static func text(from date: Date) -> String {
        date.formatted(Date.ISO8601FormatStyle(includingFractionalSeconds: true))
    }
}
