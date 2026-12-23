import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

public struct HTTPRequest: Sendable, Equatable {
    public var method: String
    public var path: String
    public var query: [URLQueryItem] = []
    public var headers: [String: String] = [:]
    public var body: Data?

    public init(_ method: String, _ path: String, query: [URLQueryItem] = [], headers: [String: String] = [:], body: Data? = nil) {
        (self.method, self.path, self.query, self.headers, self.body) = (method, path, query, headers, body)
    }
}

public struct HTTPResponse: Sendable, Equatable {
    public let status: Int
    /// Names in lower case.
    public let headers: [String: String]
    public let body: Data

    public init(status: Int, headers: [String: String] = [:], body: Data = Data()) {
        (self.status, self.headers, self.body) = (status, headers, body)
    }
}

/// The two ways to get no response. They differ for anything that must not happen twice.
public enum TransportFailure: Error, Equatable, Sendable {
    /// There was no connection, so the server never saw the request.
    case notSent
    /// The request may have arrived and been carried out.
    case noReply
}

public protocol Transport: Sendable {
    func send(_ request: HTTPRequest) async throws -> HTTPResponse
}

public struct URLSessionTransport: Transport {
    private let base: URL
    private let session: URLSession

    public init(base: URL) {
        self.base = base
        // Ephemeral, because pages and figures would otherwise be cached on disk in the clear.
        let settings = URLSessionConfiguration.ephemeral
        settings.httpShouldSetCookies = false
        settings.httpCookieAcceptPolicy = .never
        settings.urlCache = nil
        settings.timeoutIntervalForRequest = 60
        session = URLSession(configuration: settings)
    }

    public func send(_ request: HTTPRequest) async throws -> HTTPResponse {
        guard var parts = URLComponents(url: base, resolvingAgainstBaseURL: false) else { throw TransportFailure.notSent }
        parts.path = (parts.path.hasSuffix("/") ? String(parts.path.dropLast()) : parts.path) + request.path
        if !request.query.isEmpty { parts.queryItems = request.query }
        guard let url = parts.url else { throw TransportFailure.notSent }
        var outgoing = URLRequest(url: url)
        outgoing.httpMethod = request.method
        outgoing.httpBody = request.body
        for (name, value) in request.headers { outgoing.setValue(value, forHTTPHeaderField: name) }
        do {
            let (body, response) = try await session.data(for: outgoing)
            guard let response = response as? HTTPURLResponse else { throw TransportFailure.noReply }
            var headers: [String: String] = [:]
            for (name, value) in response.allHeaderFields {
                if let name = name as? String, let value = value as? String { headers[name.lowercased()] = value }
            }
            return HTTPResponse(status: response.statusCode, headers: headers, body: body)
        } catch let error as URLError {
            switch error.code {
            case .notConnectedToInternet, .cannotFindHost, .cannotConnectToHost, .dnsLookupFailed, .dataNotAllowed, .internationalRoamingOff:
                throw TransportFailure.notSent
            default:
                throw TransportFailure.noReply
            }
        }
    }
}
