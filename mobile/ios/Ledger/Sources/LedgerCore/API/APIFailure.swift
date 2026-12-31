import Foundation

/// A refusal from the server, with the code the app translates.
public struct Refusal: Error, Equatable, Sendable {
    public let status: Int
    public let code: String
    /// Seconds, when the server asks for a wait.
    public let retryAfter: Int?
    /// The first copy, when a file is a duplicate.
    public let documentId: String?
    /// The entries that a `SAME_PAYMENT` looks like.
    public let entries: [Alike]

    public init(status: Int, code: String, retryAfter: Int? = nil, documentId: String? = nil, entries: [Alike] = []) {
        (self.status, self.code, self.retryAfter, self.documentId, self.entries) = (status, code, retryAfter, documentId, entries)
    }

    init(_ response: HTTPResponse) {
        struct Body: Decodable {
            struct Detail: Decodable { let code: String }
            let error: Detail
            let documentId: String?
        }
        struct Found: Decodable { let entries: [Alike] }
        let body = try? JSONDecoder().decode(Body.self, from: response.body)
        self.init(status: response.status, code: body?.error.code ?? "UNKNOWN",
                  retryAfter: response.headers["retry-after"].flatMap { Int($0) }, documentId: body?.documentId,
                  entries: (try? JSONDecoder().decode(Found.self, from: response.body))?.entries ?? [])
    }
}

public enum APIFailure: Error, Equatable, Sendable {
    case offline
    /// The request may have been carried out.
    case noReply
    case signedOut
    case refused(Refusal)
    /// A success whose content this app does not understand.
    case unreadable

    var refusal: Refusal? {
        if case .refused(let refusal) = self { refusal } else { nil }
    }

    /// Whether the thing that was asked for may have happened anyway.
    var mayHaveHappened: Bool {
        switch self {
        case .noReply, .unreadable: true
        // These two come from something in front of the server, which can give up while the server goes on.
        case .refused(let refusal): refusal.status == 502 || refusal.status == 504
        case .offline, .signedOut: false
        }
    }
}

/// What a screen shows when something did not work.
public enum Problem: Error, Equatable, Sendable {
    case offline, noReply, signedOut, failed
    case refused(code: String, retryAfter: Int?)

    public init(_ error: any Error) {
        switch error {
        case let problem as Problem: self = problem
        case APIFailure.offline: self = .offline
        case APIFailure.noReply: self = .noReply
        case APIFailure.signedOut: self = .signedOut
        case APIFailure.refused(let refusal): self = .refused(code: refusal.code, retryAfter: refusal.retryAfter)
        default: self = .failed
        }
    }

    public var code: String? {
        if case .refused(let code, _) = self { code } else { nil }
    }

    public var isOffline: Bool { self == .offline || self == .noReply }

    public func text(_ wording: Wording) -> String {
        switch self {
        case .offline: return wording(.errOffline)
        case .noReply: return wording(.errNoReply)
        case .signedOut: return wording(.authEnded)
        case .failed: return wording(.errFailed)
        case .refused(let code, let wait):
            switch code {
            case "WAIT":
                let seconds = max(1, wait ?? 60)
                return seconds < 120 ? wording(.errWait, ["n": String(seconds)]) : wording(.errWaitLong, ["n": String((seconds + 59) / 60)])
            case "PAGE_SETTLED": return wording(.docsSettled)
            case "FILE_DELETED": return wording(.docsDeleted)
            default: return wording(Message(rawValue: "err.\(code)") ?? .errFailed)
            }
        }
    }
}
