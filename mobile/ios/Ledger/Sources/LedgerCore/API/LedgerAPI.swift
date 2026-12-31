import Foundation

/// The calls of one signed-in person.
///
/// It holds the ticket of one sign-in and not the token. When that sign-in is over, every call here
/// fails, also one that was already on its way. Otherwise a photo or an entry of the last person
/// could be sent with the token of the next one.
public struct LedgerAPI: Sendable {
    private let transport: any Transport
    private let keeper: SessionKeeper
    private let ticket: Int

    public init(transport: any Transport, keeper: SessionKeeper, ticket: Int) {
        (self.transport, self.keeper, self.ticket) = (transport, keeper, ticket)
    }

    // MARK: People

    public func me() async throws -> Me { try await get("/v1/me") }

    public func changePassword(current: String, new: String) async throws {
        _ = try await send(HTTPRequest("POST", "/v1/me/password", headers: json, body: write(["current": current, "password": new])))
    }

    public func closeAccount(password: String) async throws {
        _ = try await send(HTTPRequest("POST", "/v1/me/close", headers: json, body: write(["password": password])))
    }

    public func invite() async throws -> Invitation {
        // No body and no content type: the server refuses an empty body that claims to be JSON.
        try await read(Invitation.self, from: send(HTTPRequest("POST", "/v1/invitations")))
    }

    // MARK: Pages

    /// A duplicate is a delivery: it is what a second try looks like when the first reply was lost.
    public func upload(_ bytes: Data, fileName: String) async throws -> Delivery {
        struct Made: Decodable { let documentId: String }
        let name = fileName.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? "page"
        let request = HTTPRequest("POST", "/v1/documents", headers: ["Content-Type": "application/octet-stream", "X-File-Name": name], body: bytes)
        do {
            return Delivery(documentId: try await read(Made.self, from: send(request)).documentId, alreadyThere: false)
        } catch APIFailure.refused(let refusal) where refusal.status == 409 && refusal.code == "DUPLICATE" {
            return Delivery(documentId: refusal.documentId, alreadyThere: true)
        }
    }

    public func documents(before: String?) async throws -> Page<DocumentSummary> {
        struct List: Decodable { let documents: [DocumentSummary]; let next: String? }
        let list: List = try await get("/v1/documents", query: cursor(before))
        return Page(items: list.documents, next: list.next)
    }

    public func document(_ id: String) async throws -> DocumentDetail { try await get("/v1/documents/\(id)") }

    public func page(_ number: Int, of id: String) async throws -> PageContent {
        let response = try await send(HTTPRequest("GET", "/v1/documents/\(id)/page", query: [URLQueryItem(name: "page", value: String(number))]))
        if response.headers["content-type"]?.hasPrefix("text/") == true {
            return .text(String(decoding: response.body, as: UTF8.self))
        }
        return .picture(response.body)
    }

    public func extract(_ id: String) async throws {
        _ = try await send(HTTPRequest("POST", "/v1/documents/\(id)/extract"))
    }

    // MARK: The ledger

    /// The published rate for a day, or nothing when there is none.
    public func offer(from currency: String, to home: String, on day: Day) async throws -> RateOffer? {
        struct Answer: Decodable { let offer: RateOffer? }
        let answer: Answer = try await get("/v1/rates", query: [URLQueryItem(name: "from", value: currency), URLQueryItem(name: "to", value: home), URLQueryItem(name: "day", value: day.text)])
        return answer.offer
    }

    public func preview(_ input: EntryInput) async throws -> EntryPreview {
        try await post("/v1/preview", input)
    }

    public func lock(_ input: EntryInput, line: Int, of extraction: String) async throws -> LockedEntry {
        try await post("/v1/extractions/\(extraction)/lines/\(line)/lock", input)
    }

    /// `key` is made up once per entry. The server refuses it the second time, so an entry cannot be added twice.
    public func add(_ input: EntryInput, key: String) async throws -> LockedEntry {
        var input = input
        input.key = key
        return try await post("/v1/entries", input)
    }

    public func correct(_ entry: String, _ fixes: EntryFixes) async throws -> LockedEntry {
        try await post("/v1/entries/\(entry)/correct", fixes)
    }

    /// The entry stays in the list with the reason, and stops counting.
    public func remove(_ entry: String, reason: String) async throws {
        _ = try await send(HTTPRequest("POST", "/v1/entries/\(entry)/void", headers: json, body: write(["reason": reason])))
    }

    public func check(_ entry: String, state: Entry.Check.State, note: String?) async throws {
        struct Body: Encodable {
            let state: Entry.Check.State
            let note: String?
            enum CodingKeys: String, CodingKey { case state, note }
            func encode(to encoder: any Encoder) throws {
                var fields = encoder.container(keyedBy: CodingKeys.self)
                try fields.encode(state, forKey: .state)
                try fields.encode(note, forKey: .note)
            }
        }
        _ = try await send(HTTPRequest("POST", "/v1/entries/\(entry)/checks", headers: json, body: write(Body(state: state, note: note))))
    }

    public func entries(before: String?) async throws -> Page<Entry> {
        struct List: Decodable { let entries: [Entry]; let next: String? }
        let list: List = try await get("/v1/entries", query: cursor(before))
        return Page(items: list.entries, next: list.next)
    }

    public func entry(_ id: String) async throws -> Entry { try await get("/v1/entries/\(id)") }

    public func csv() async throws -> Data { try await send(HTTPRequest("GET", "/v1/entries.csv")).body }

    // MARK: Figures

    public func overview() async throws -> Overview { try await get("/v1/overview") }
    public func deadlines() async throws -> DeadlineList { try await get("/v1/deadlines") }
    public func setAside() async throws -> SetAside { try await get("/v1/set-aside") }

    public func rules() async throws -> RuleNotes { try await get("/v1/rules") }

    /// The server keeps the choice and answers with the new figure.
    public func choose(_ way: TaxWay, taxYear: Int) async throws -> SetAside {
        struct Body: Encodable {
            let taxYear: Int
            var scheme: String?
            var percent: String?
        }
        var body = Body(taxYear: taxYear)
        switch way {
        case .scheme(let id): body.scheme = id
        case .percent(let typed): body.percent = Typed.number(typed)
        case .usual: break
        }
        return try await post("/v1/tax-choice", body)
    }

    // MARK: Suggestions, and asking an accountant

    public func suggestions() async throws -> SuggestionList { try await get("/v1/suggestions") }

    public func putAway(_ suggestion: String, taxYear: Int) async throws {
        _ = try await send(HTTPRequest("POST", "/v1/suggestions/\(suggestion)/away", query: [URLQueryItem(name: "taxYear", value: String(taxYear))]))
    }

    public func help() async throws -> HelpAnswer { try await get("/v1/help") }

    /// Sent once and kept nowhere on the phone, also when it does not arrive.
    public func ask(_ question: String, language: Language) async throws -> HelpAnswer {
        try await post("/v1/help", ["question": question, "language": language.rawValue])
    }

    /// The accountant who was on the screen. If the team has offered another one since, nobody is let in.
    public func letIn(_ accountant: String, request: String) async throws -> Invitation {
        try await post("/v1/help/\(request)/accept", ["accountantId": accountant])
    }

    public func decline(_ accountant: String, request: String) async throws {
        _ = try await send(HTTPRequest("POST", "/v1/help/\(request)/decline", headers: json, body: write(["accountantId": accountant])))
    }

    public func closeHelp(_ request: String) async throws { _ = try await send(HTTPRequest("POST", "/v1/help/\(request)/close")) }

    // MARK: Reminders

    public func reminders() async throws -> ReminderChoice { try await get("/v1/reminders") }

    public func remind(daysAhead: Int, web: Bool) async throws -> ReminderChoice {
        try await read(ReminderChoice.self, from: send(HTTPRequest("PUT", "/v1/reminders", headers: json, body: write(ReminderChoice(daysAhead: daysAhead, web: web)))))
    }

    // MARK: Sending

    private func cursor(_ before: String?) -> [URLQueryItem] { before.map { [URLQueryItem(name: "before", value: $0)] } ?? [] }

    private func get<Value: Decodable>(_ path: String, query: [URLQueryItem] = []) async throws -> Value {
        try await read(Value.self, from: send(HTTPRequest("GET", path, query: query)))
    }

    private func post<Value: Decodable>(_ path: String, _ body: some Encodable) async throws -> Value {
        try await read(Value.self, from: send(HTTPRequest("POST", path, headers: json, body: write(body))))
    }

    private func send(_ request: HTTPRequest) async throws -> HTTPResponse {
        let token = try await keeper.token(for: ticket)
        var response = try await attempt(request, token)
        if Self.sessionIsOver(response) {
            // Another call may have renewed the token while this one was on its way. The server did
            // nothing with a refused token, so sending once more is safe.
            let newer = try await keeper.token(afterRefusalOf: token, for: ticket)
            response = try await attempt(request, newer)
            if Self.sessionIsOver(response) {
                _ = try await keeper.token(afterRefusalOf: newer, for: ticket)
                throw APIFailure.signedOut
            }
        }
        guard (200..<300).contains(response.status) else { throw APIFailure.refused(Refusal(response)) }
        return response
    }

    private func attempt(_ request: HTTPRequest, _ token: String) async throws -> HTTPResponse {
        var signed = request
        signed.headers.merge(bearer(token)) { _, new in new }
        return try await exchange(signed, over: transport)
    }

    /// A wrong password is also a 401, and does not end the session.
    private static func sessionIsOver(_ response: HTTPResponse) -> Bool {
        response.status == 401 && Refusal(response).code == "SIGN_IN"
    }
}

/// One part of a long list.
public struct Page<Item: Sendable>: Sendable {
    public let items: [Item]
    public let next: String?

    public init(items: [Item], next: String?) { (self.items, self.next) = (items, next) }
}
