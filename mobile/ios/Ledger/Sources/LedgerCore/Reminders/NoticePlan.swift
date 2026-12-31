import Foundation

/// One notice that the phone gives by itself. It has the name of a duty and its date, and never an amount.
public struct LocalNotice: Equatable, Identifiable, Sendable {
    /// The rule, its date and the days ahead, so another choice of days is another notice.
    public let id: String
    /// It comes at `NoticePlan.hour` on this day, on the clock of the phone.
    public let day: Day
    public let title: String
    public let text: String
}

/// Decides which notices to set. It reads no clock and touches no phone, so all of it can be tested.
public enum NoticePlan {
    public static let choices = [1, 3, 7, 14, 30]
    public static let usual = 7
    public static let hour = 9
    /// iOS keeps 64 and drops the rest without a word.
    public static let limit = 60

    /// One notice for each date, the nearest first. When the chosen day is already behind, it comes on the next morning that is
    /// not after the date. `told` holds the ids that were already given, so nothing is said twice.
    public static func notices(for dates: [Deadline], daysAhead: Int?, wording: Wording, now: Date, zone: TimeZone, told: Set<String> = []) -> [LocalNotice] {
        guard let daysAhead else { return [] }
        var clock = Calendar(identifier: .gregorian)
        clock.timeZone = zone
        let today = Day(now, in: zone)
        let first = clock.component(.hour, from: now) < hour ? today : today.adding(1)
        var seen = told, all: [LocalNotice] = []
        for deadline in dates {
            guard let due = Day(deadline.date) else { continue }
            let id = "\(deadline.rule ?? deadline.labelKey)|\(due.text)|\(daysAhead)"
            let day = max(due.adding(-daysAhead), first)
            guard day <= due, seen.insert(id).inserted else { continue }
            all.append(LocalNotice(id: id, day: day, title: wording.named(deadline.name, deadline.labelKey), text: wording.date(due.text)))
        }
        return Array(all.sorted { ($0.day, $0.id) < ($1.day, $1.id) }.prefix(limit))
    }
}

/// What gives the notices: the phone, or a stand-in in a test.
public protocol NoticeBell: Sendable {
    func isAllowed() async -> Bool
    /// Asks the person, the first time. After that iOS answers by itself.
    func ask() async -> Bool
    /// Sets these and takes away all the others.
    func set(_ notices: [LocalNotice]) async
}

/// A phone that gives none.
public struct SilentBell: NoticeBell {
    public init() {}
    public func isAllowed() async -> Bool { false }
    public func ask() async -> Bool { false }
    public func set(_ notices: [LocalNotice]) async {}
}
