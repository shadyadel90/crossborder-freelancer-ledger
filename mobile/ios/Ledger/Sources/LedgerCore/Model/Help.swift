import Foundation

/// General information from the country's file, with the page it rests on. Never advice.
public struct Suggestion: Codable, Equatable, Identifiable, Sendable {
    public let id: String
    public let text: Both
    /// Something the app does not know, asked and never assumed.
    public let ask: Both?
    public let source: RuleSource
    /// Put away for this tax year.
    public var away: Bool
}

public struct SuggestionList: Codable, Equatable, Sendable {
    public let taxYear: Int
    public var suggestions: [Suggestion]

    /// What a person has not put away.
    public var standing: [Suggestion] { suggestions.filter { !$0.away } }
}

/// Somebody the team checked, and offers for one question.
public struct Accountant: Codable, Equatable, Identifiable, Sendable {
    public let id: String
    public let name: String
    public let country: Country
    public let licence: String
    public let issuer: String
    public let languages: [String]
    public let checkedBy: String
    public let checkedOn: String
    /// Invented, and every screen says so.
    public let sample: Bool
}

public struct HelpRequest: Codable, Equatable, Identifiable, Sendable {
    public enum State: String, Codable, CaseIterable, Sendable {
        case open, offered, accepted

        public var name: Message {
            switch self {
            case .open: .helpStateOpen
            case .offered: .helpStateOffered
            case .accepted: .helpStateAccepted
            }
        }
    }

    public let id: String
    public let taxYear: Int
    public let question: String
    public var state: State
    public let askedAt: String
    public let accountant: Accountant?
}

public struct HelpAnswer: Codable, Equatable, Sendable {
    /// Whether the team knows a real accountant for this country.
    public let listed: Bool
    /// The one that is not closed.
    public var request: HelpRequest?
}

/// An accountant's name under one version of the rules.
public struct Signature: Codable, Equatable, Sendable {
    public let name: String
    public let licence: String
    public let on: String
    /// A sample signature never takes away the line that nobody has checked.
    public let sample: Bool
}

/// What the server keeps about reminders. `web` is the choice of the web app, and the phone sends it back as it was.
public struct ReminderChoice: Codable, Equatable, Sendable {
    public let daysAhead: Int?
    public let web: Bool
}
