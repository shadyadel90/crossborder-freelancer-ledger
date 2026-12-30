import Foundation
@testable import LedgerCore

let start = Date(timeIntervalSince1970: 1_800_000_000)
let day: TimeInterval = 86_400

/// Real answers of the server in `apps/api`, saved from a run with invented data and the offline reader.
func fixture(_ name: String) throws -> Data {
    let folder = Bundle.module.resourceURL!.appendingPathComponent("Fixtures")
    return try Data(contentsOf: folder.appendingPathComponent("\(name).json"))
}

func fixture<Value: Decodable>(_ name: String, as type: Value.Type) throws -> Value {
    try JSONDecoder().decode(type, from: fixture(name))
}

/// What the server says about a country whose rules nobody has read, with a currency of three decimals.
let basicFigures = #"""
{"pack":{"id":"KW-2026","version":"0"},"taxYear":2026,"taxYearStart":{"month":1,"day":1},"currency":"KWD","entries":1,"receipts":"1250.125","expenses":"0.000","profit":"1250.125","setAside":"0.000","yours":"1250.125","buckets":[],
"figure":false,"why":"NO_RULES","level":"basic","borrowed":null,"readOn":null,"scheme":null,"schemes":[],"own":null,"notCounted":[{"en":"Every tax.","ar":"كل الضرائب."}],"was":null}
"""#

func reply(_ status: Int, _ json: String = "", headers: [String: String] = [:]) -> HTTPResponse {
    HTTPResponse(status: status, headers: headers, body: Data(json.utf8))
}

func refusal(_ status: Int, _ code: String, headers: [String: String] = [:]) -> HTTPResponse {
    reply(status, #"{"error":{"code":"\#(code)","message":"for a person"}}"#, headers: headers)
}

func session(_ token: String, expiresIn time: TimeInterval = 30 * day, code: String? = nil) -> String {
    let extra = code.map { #","recoveryCode":"\#($0)""# } ?? ""
    return #"{"token":"\#(token)","expiresAt":"\#(Instant.text(from: start.addingTimeInterval(time)))"\#(extra)}"#
}

/// Stands in for the network. It answers what a test told it to and remembers what it was sent.
actor FakeServer: Transport {
    typealias Answer = @Sendable (HTTPRequest) async throws -> HTTPResponse

    private(set) var requests: [HTTPRequest] = []
    private var answers: [String: Answer] = [:]

    func on(_ route: String, _ answer: @escaping Answer) { answers[route] = answer }

    func send(_ request: HTTPRequest) async throws -> HTTPResponse {
        requests.append(request)
        guard let answer = answers["\(request.method) \(request.path)"] else { return refusal(404, "NOT_FOUND") }
        return try await answer(request)
    }

    func sent(_ route: String) -> [HTTPRequest] { requests.filter { "\($0.method) \($0.path)" == route } }
    func tokens(_ route: String) -> [String] { sent(route).compactMap { $0.headers["Authorization"] } }
}

/// Holds a caller until the test opens it, so a test decides what happens in between.
actor Gate {
    private var isOpen = false
    private var waiting: [CheckedContinuation<Void, Never>] = []
    private(set) var arrivals = 0

    func pass() async {
        arrivals += 1
        if !isOpen { await withCheckedContinuation { waiting.append($0) } }
    }

    func open() {
        isOpen = true
        waiting.forEach { $0.resume() }
        waiting = []
    }

    func someoneIsWaiting() async {
        while arrivals == 0 { await Task.yield() }
    }
}

actor Log<Item: Sendable> {
    private(set) var items: [Item] = []
    func add(_ item: Item) { items.append(item) }
}

@MainActor
final class MemorySettings: AppSettings {
    var language: Language?
    var hasRunBefore: Bool
    var givesNotices = false
    var noticeTimes: [String: Date] = [:]
    init(hasRunBefore: Bool = true) { self.hasRunBefore = hasRunBefore }
}

func stored(_ token: String = "old", left: TimeInterval = 30 * day, code: String? = nil, me: Me? = nil) -> StoredSession {
    StoredSession(token: token, expiresAt: start.addingTimeInterval(left), email: "mona@example.test", me: me, unsavedRecoveryCode: code)
}

func keeper(on server: FakeServer, vault: any SessionVault, now: @escaping @Sendable () -> Date = { start }) -> SessionKeeper {
    let accounts = AccountAPI(transport: server)
    return SessionKeeper(vault: vault, now: now, renew: { try await accounts.renew($0) }, end: { await accounts.end($0) })
}

/// An API for a session that is already in the vault.
func signedIn(_ server: FakeServer, _ kept: StoredSession = stored()) async throws -> LedgerAPI {
    let keeper = keeper(on: server, vault: MemoryVault(kept))
    _ = try await keeper.restore()
    return LedgerAPI(transport: server, keeper: keeper, ticket: await keeper.ticket)
}

func jsonObject(_ request: HTTPRequest?) throws -> [String: Any] {
    try JSONSerialization.jsonObject(with: request?.body ?? Data()) as? [String: Any] ?? [:]
}
