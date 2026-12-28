import Foundation

/// The calls that need no session, because they start or end one.
public struct AccountAPI: Sendable {
    private let transport: any Transport

    public init(transport: any Transport) { self.transport = transport }

    public func signUp(email: String, password: String, name: String, country: Country) async throws -> IssuedSession {
        try await post("/v1/accounts", ["email": email, "password": password, "name": name, "country": country.code, "device": "phone"])
    }

    /// Every country a person can sign up from. It says nothing about anyone.
    public func countries() async throws -> [Place] {
        struct List: Decodable { let countries: [Place] }
        let response = try await exchange(HTTPRequest("GET", "/v1/countries"), over: transport)
        guard (200..<300).contains(response.status) else { throw APIFailure.refused(Refusal(response)) }
        return try read(List.self, from: response).countries
    }

    public func signIn(email: String, password: String) async throws -> IssuedSession {
        try await post("/v1/sessions", ["email": email, "password": password, "device": "phone"])
    }

    public func recover(email: String, code: String, password: String) async throws -> IssuedSession {
        try await post("/v1/recovery", ["email": email, "code": code, "password": password, "device": "phone"])
    }

    public func accept(invitation: String, email: String, password: String, name: String) async throws -> IssuedSession {
        try await post("/v1/invitations/accept", ["code": invitation, "email": email, "password": password, "name": name, "device": "phone"])
    }

    /// The old token stops working as soon as the server answers.
    public func renew(_ token: String) async throws -> IssuedSession {
        let response = try await exchange(HTTPRequest("POST", "/v1/sessions/renew", headers: bearer(token)), over: transport)
        guard (200..<300).contains(response.status) else { throw APIFailure.refused(Refusal(response)) }
        return try read(IssuedSession.self, from: response)
    }

    /// Best effort. Without a connection the server keeps the session until it expires.
    public func end(_ token: String) async {
        _ = try? await transport.send(HTTPRequest("DELETE", "/v1/sessions", headers: bearer(token)))
    }

    private func post(_ path: String, _ fields: [String: String]) async throws -> IssuedSession {
        let request = HTTPRequest("POST", path, headers: json, body: try write(fields))
        let response = try await exchange(request, over: transport)
        guard (200..<300).contains(response.status) else { throw APIFailure.refused(Refusal(response)) }
        return try read(IssuedSession.self, from: response)
    }
}

let json = ["Content-Type": "application/json"]
func bearer(_ token: String) -> [String: String] { ["Authorization": "Bearer \(token)"] }

func write(_ value: some Encodable) throws -> Data { try JSONEncoder().encode(value) }

func read<Value: Decodable>(_ type: Value.Type, from response: HTTPResponse) throws -> Value {
    do { return try JSONDecoder().decode(type, from: response.body) } catch { throw APIFailure.unreadable }
}

func exchange(_ request: HTTPRequest, over transport: any Transport) async throws -> HTTPResponse {
    do {
        return try await transport.send(request)
    } catch TransportFailure.notSent {
        throw APIFailure.offline
    } catch {
        throw APIFailure.noReply
    }
}
