import Foundation
import Testing
@testable import LedgerCore

@Suite struct SessionTests {
    @Test func manyCallersShareOneRenewal() async throws {
        let server = FakeServer(), vault = MemoryVault(stored(left: 10 * day)), gate = Gate()
        await server.on("POST /v1/sessions/renew") { _ in
            await gate.pass()
            return reply(201, session("new"))
        }
        let keeper = keeper(on: server, vault: vault)
        _ = try await keeper.restore()
        let tokens = try await withThrowingTaskGroup(of: String.self) { group in
            for _ in 0..<20 { group.addTask { try await keeper.token(for: 0) } }
            await gate.someoneIsWaiting()
            await gate.open()
            return try await group.reduce(into: []) { $0.append($1) }
        }
        #expect(tokens == Array(repeating: "new", count: 20))
        #expect(await server.tokens("POST /v1/sessions/renew") == ["Bearer old"])
        #expect(vault.load()?.token == "new")
    }

    @Test func aYoungTokenIsNotRenewed() async throws {
        let server = FakeServer(), keeper = keeper(on: server, vault: MemoryVault(stored(left: 24 * day)))
        _ = try await keeper.restore()
        #expect(try await keeper.token(for: 0) == "old")
        #expect(await server.requests.isEmpty)
    }

    @Test func signingOutDuringARenewalWins() async throws {
        let server = FakeServer(), vault = MemoryVault(stored(left: 10 * day)), gate = Gate()
        await server.on("POST /v1/sessions/renew") { _ in
            await gate.pass()
            return reply(201, session("new"))
        }
        await server.on("DELETE /v1/sessions") { _ in reply(204) }
        let keeper = keeper(on: server, vault: vault)
        _ = try await keeper.restore()
        let caller = Task { try await keeper.token(for: 0) }
        await gate.someoneIsWaiting()
        let leaving = Task { try await keeper.signOut() }
        while await keeper.held != nil { await Task.yield() }
        await gate.open()
        try await leaving.value

        await #expect(throws: APIFailure.signedOut) { try await caller.value }
        #expect(await keeper.held == nil)
        #expect(vault.load() == nil)
        // The renewal made a new session on the server. It must not stay open there.
        #expect(await server.tokens("DELETE /v1/sessions") == ["Bearer new"])
    }

    @Test func aRenewalWithoutNetworkKeepsTheOldTokenAndWaitsBeforeTheNextTry() async throws {
        let server = FakeServer(), time = Moving(start)
        await server.on("POST /v1/sessions/renew") { _ in throw TransportFailure.notSent }
        let keeper = keeper(on: server, vault: MemoryVault(stored(left: 10 * day)), now: { time.now })
        _ = try await keeper.restore()
        #expect(try await keeper.token(for: 0) == "old")
        #expect(try await keeper.token(for: 0) == "old")
        #expect(await server.sent("POST /v1/sessions/renew").count == 1)
        time.now = start.addingTimeInterval(301)
        _ = try await keeper.token(for: 0)
        #expect(await server.sent("POST /v1/sessions/renew").count == 2)
    }

    @Test func aRefusedRenewalEndsTheSessionAndSaysSo() async throws {
        let server = FakeServer(), vault = MemoryVault(stored(left: 1)), ended = Log<Int>()
        await server.on("POST /v1/sessions/renew") { _ in refusal(401, "SIGN_IN") }
        let keeper = keeper(on: server, vault: vault)
        await keeper.whenEnded { await ended.add($0) }
        _ = try await keeper.restore()
        await #expect(throws: APIFailure.signedOut) { try await keeper.token(for: 0) }
        #expect(vault.load() == nil)
        #expect(await ended.items == [0])
    }

    @Test func aCallThatCrossedARenewalIsSentAgainWithTheNewToken() async throws {
        let server = FakeServer(), time = Moving(start), keeper = keeper(on: server, vault: MemoryVault(stored("first")), now: { time.now })
        _ = try await keeper.restore()
        let api = LedgerAPI(transport: server, keeper: keeper, ticket: 0)
        await server.on("POST /v1/sessions/renew") { _ in reply(201, session("second", expiresIn: 60 * day)) }
        await server.on("GET /v1/me") { request in
            if request.headers["Authorization"] == "Bearer second" { return HTTPResponse(status: 200, body: try fixture("me")) }
            // Another call renews the token while this one is on its way with the old one.
            time.now = start + 8 * day
            _ = try await keeper.token(for: 0)
            return refusal(401, "SIGN_IN")
        }
        #expect(try await api.me().name == "Mona Example")
        #expect(await server.tokens("GET /v1/me") == ["Bearer first", "Bearer second"])
    }

    @Test func aCallOfTheLastPersonNeverUsesTheTokenOfTheNext() async throws {
        let server = FakeServer(), keeper = keeper(on: server, vault: MemoryVault())
        await server.on("POST /v1/documents") { _ in reply(201, #"{"documentId":"d"}"#) }
        await server.on("DELETE /v1/sessions") { _ in reply(204) }
        let first = await keeper.begin(IssuedSession(token: "first", expiresAt: Instant.text(from: start + 30 * day)), email: "a@example.test")
        let old = LedgerAPI(transport: server, keeper: keeper, ticket: first)
        try await keeper.signOut()
        let second = await keeper.begin(IssuedSession(token: "second", expiresAt: Instant.text(from: start + 30 * day)), email: "b@example.test")
        await #expect(throws: APIFailure.signedOut) { try await old.upload(Data([1]), fileName: "a.png") }
        #expect(await server.sent("POST /v1/documents").isEmpty)
        _ = try await LedgerAPI(transport: server, keeper: keeper, ticket: second).upload(Data([1]), fileName: "a.png")
        #expect(await server.tokens("POST /v1/documents") == ["Bearer second"])
    }

    @Test func aWrongPasswordDoesNotEndTheSession() async throws {
        let server = FakeServer(), vault = MemoryVault(stored())
        await server.on("POST /v1/me/password") { _ in refusal(401, "WRONG_SIGN_IN") }
        let keeper = keeper(on: server, vault: vault)
        _ = try await keeper.restore()
        let api = LedgerAPI(transport: server, keeper: keeper, ticket: 0)
        await #expect(throws: APIFailure.refused(Refusal(status: 401, code: "WRONG_SIGN_IN"))) { try await api.changePassword(current: "a", new: "b") }
        #expect(await server.requests.count == 1)
        #expect(vault.load()?.token == "old")
    }
}

/// A clock the test moves.
final class Moving: @unchecked Sendable {
    private let lock = NSLock()
    private var time: Date
    init(_ time: Date) { self.time = time }
    var now: Date {
        get { lock.withLock { time } }
        set { lock.withLock { time = newValue } }
    }
}
