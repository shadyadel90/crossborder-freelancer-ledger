import Foundation
import Testing
@testable import LedgerCore

private let english = Wording(.english, country: Country("KW")), arabic = Wording(.arabic, country: Country("KW"))
private func decode<Value: Decodable>(_ json: String, as type: Value.Type = Value.self) throws -> Value { try JSONDecoder().decode(type, from: Data(json.utf8)) }
private func place(_ code: String, _ currency: String, _ level: String) -> Place { Place(code: Country(code), currency: currency, level: level) }

/// The figures of the sample person in the United Kingdom, with some fields changed.
private func figures(with changes: [String: Any] = [:]) throws -> SetAside {
    let all = try #require(try JSONSerialization.jsonObject(with: fixture("sample-GB")) as? [String: Any])
    var one = try #require(all["setAside"] as? [String: Any])
    one.merge(changes) { _, new in new }
    return try JSONDecoder().decode(SetAside.self, from: JSONSerialization.data(withJSONObject: one))
}

/// Every country, and not only the three of the sample people.
@Suite struct CountryTests {
    @Test func aCountryWithoutRulesHasNoFigure() throws {
        let figures = try decode(basicFigures, as: SetAside.self)
        #expect(!figures.figure && figures.canChoose)
        #expect(english.why(figures).line == .taxNone && english.why(figures).way == .taxNoneGo)
        #expect(english.levelLines(figures) == [english(.taxGrouping)])
        #expect(arabic.both(figures.notCounted[0]) == "كل الضرائب.")
        // Three decimals stay three, and a currency without any gets none.
        #expect(english.amount(figures.receipts, figures.currency) == "\u{2066}1,250.125 KWD\u{2069}")
        #expect(english.amount("1250", "JPY") == "\u{2066}1,250 JPY\u{2069}")
    }

    @Test func aNewerServerIsUnderstood() throws {
        let text = basicFigures.replacingOccurrences(of: "\"NO_RULES\"", with: "\"MOONLIGHT\"").replacingOccurrences(of: "\"basic\"", with: "\"certain\"")
            .replacingOccurrences(of: "\"was\":null", with: "\"was\":null,\"extra\":{\"a\":[1]}")
        let figures = try decode(text, as: SetAside.self)
        #expect(english.why(figures).line == .taxNone && english.why(figures).way == .taxNoneGo)
        #expect(english.levelLines(figures).isEmpty)
        #expect(english.level("certain").isEmpty && english.level("basic") == "no tax figure yet")
    }

    @Test func anOlderServerIsUnderstood() throws {
        // These files were saved before the server knew levels.
        let old = try fixture("set-aside", as: SetAside.self), dates = try fixture("deadlines", as: DeadlineList.self), preview = try fixture("preview", as: EntryPreview.self)
        #expect(old.figure && !old.canChoose && old.why == nil && old.schemes.isEmpty)
        #expect(english.levelLines(old).isEmpty)
        #expect(english.named(old.buckets[0].name, old.buckets[0].labelKey) == "Income tax")
        #expect(dates.level == nil && dates.taxYearStart == nil)
        #expect(preview.hasFigure)
    }

    @Test func aPreviewWithoutAFigureIsRead() throws {
        let preview = try decode(#"{"amount":{"amount":"1.000","currency":"KWD"},"home":{"amount":"1.000","currency":"KWD"},"rate":"1","taxYear":2026,"figure":false,"change":null}"#, as: EntryPreview.self)
        #expect(!preview.hasFigure && preview.change == nil && preview.setAside == nil)
    }

    @Test func theLinesBesideAFigureSayHowSureItIs() throws {
        let words = Wording(.english, country: .GB), gone: [String: Any] = ["version": "GB-2026 1", "setAside": NSNull()]
        #expect(try words.levelLines(figures()).count == 1)
        #expect(try words.levelLines(figures()).first?.contains("27 Dec 2026") == true)
        #expect(try words.levelLines(figures(with: ["level": "estimate"])) == [words(.levelEstimate)])
        let borrowed = try words.levelLines(figures(with: ["borrowed": 2025]))
        #expect(borrowed.count == 2 && borrowed.last?.contains("2025/26") == true && borrowed.last?.contains("2026/27") == true)
        #expect(try words.levelLines(figures(with: ["own": 2250, "borrowed": 2025])).isEmpty)
        #expect(try words.levelLines(figures(with: ["was": ["version": "GB-2026 1", "setAside": "10.00"]])).last?.contains("10.00 GBP") == true)
        #expect(try words.levelLines(figures(with: ["was": gone])).last == words(.taxWasGone))
    }

    @Test func namesComeFromTheServerInBothLanguages() throws {
        let date = try decode(#"""
        {"id":"a","labelKey":"cal.title","name":{"en":"File it","ar":"قدّمه"},"when":{"en":"Everyone.","ar":"الكل."},"taxYear":2026,"date":"2027-01-31","movedFrom":null,
        "source":{"title":"t","publisher":"p","url":"https://example.test","checkedOn":"2026-12-01","official":true}}
        """#, as: Deadline.self)
        #expect(english.named(date.name, date.labelKey) == "File it" && arabic.named(date.name, date.labelKey) == "قدّمه")
        #expect(arabic.whom(date) == "الكل." && english.whom(date) == "Everyone.")
        #expect(date.id == "a 2026 2027-01-31")
        #expect(english.taxYear(2026, from: YearStart(month: 4, day: 6)) == "\u{2066}2026/27\u{2069}")
        #expect(Wording(.english, country: .GB).taxYear(2026, from: YearStart(month: 1, day: 1)) == "2026")
    }

    @Test func countriesAreNamedByThePhoneAndFoundInEitherLanguage() {
        let list = english.places([place("US", "USD", "estimate"), place("KW", "KWD", "basic"), place("DE", "EUR", "estimate")])
        #expect(list.map(\.name) == ["Germany", "Kuwait", "United States"])
        #expect(arabic.name(of: Country("KW")) == "الكويت")
        #expect(english.name(of: Country("nowhere")) == "nowhere")
        #expect(Wording.find(" kuw ", in: list).map(\.id) == ["KW"])
        #expect(Wording.find("الكويت", in: list).map(\.id) == ["KW"])
        #expect(Wording.find("de", in: list).map(\.id) == ["DE"])
        #expect(Wording.find("", in: list).count == 3 && Wording.find("nobody", in: list).isEmpty)
    }

    @Test func theCurrenciesAreThoseOfTheServer() {
        #expect(currencies.count == 155 && Set(currencies).isSuperset(of: ["KWD", "JPY", "NGN", "EGP"]))
    }

    @MainActor
    private func app(_ server: FakeServer, _ vault: any SessionVault) -> AppModel {
        AppModel(transport: server, vault: vault, settings: MemorySettings(), systemLanguages: ["en"], now: { start }) { _ in MemoryOutboxStore() }
    }

    @MainActor
    @Test func aPersonOfAnyCountrySignsUp() async throws {
        let server = FakeServer(), model = app(server, MemoryVault())
        await model.countries.load()
        #expect(model.countries.value == nil && model.countries.problem != nil)
        await server.on("GET /v1/countries") { _ in reply(200, #"{"countries":[{"code":"KW","currency":"KWD","level":"basic","new":1}]}"#) }
        await model.countries.load()
        #expect(model.countries.value == [place("KW", "KWD", "basic")] && model.countries.problem == nil)

        await server.on("POST /v1/accounts") { _ in reply(201, session("t")) }
        await server.on("GET /v1/me") { _ in reply(200, #"{"email":"a@example.test","name":"A","role":"owner","country":"KW","region":"eu-central","homeCurrency":"KWD"}"#) }
        #expect(await model.signUp(email: "a@example.test", password: "synthetic pass phrase", name: "A", country: Country("KW")) == nil)
        let body = try jsonObject(await server.sent("POST /v1/accounts").first)
        #expect(body["country"] as? String == "KW")
        #expect(model.workspace?.me.country == Country("KW") && model.workspace?.me.homeCurrency == "KWD")
    }

    @MainActor
    @Test func aChoiceIsSentAndItsAnswerIsTheNewFigure() async throws {
        let server = FakeServer(), route = "POST /v1/tax-choice"
        let owner = Me(email: "mona@example.test", name: "Mona Example", role: .owner, country: .GB, region: "eu-central", homeCurrency: "GBP")
        await server.on("GET /v1/set-aside") { _ in HTTPResponse(status: 200, body: try fixture("set-aside")) }
        await server.on(route) { _ in refusal(400, "BAD_REQUEST") }
        let model = app(server, MemoryVault(stored(me: owner)))
        await model.start()
        let workspace = try #require(model.workspace)
        #expect(await workspace.choose(.usual) == .failed)
        await workspace.setAside.load()
        #expect(await workspace.choose(.percent("12345678901"))?.code == "BAD_PERCENT")
        #expect(workspace.setAside.value?.figure == true)

        await server.on(route) { _ in reply(201, basicFigures) }
        #expect(await workspace.choose(.percent("٢٢٫٥")) == nil)
        #expect(workspace.setAside.value?.figure == false && workspace.setAside.problem == nil)
        #expect(await workspace.choose(.scheme("normal")) == nil)
        #expect(await workspace.choose(.usual) == nil)
        let sent = try await server.sent(route).dropFirst().map { try jsonObject($0) }
        #expect(sent.map { $0.keys.sorted() } == [["percent", "taxYear"], ["scheme", "taxYear"], ["taxYear"]])
        #expect(sent[0]["percent"] as? String == "22.5" && sent[1]["scheme"] as? String == "normal" && sent[2]["taxYear"] as? Int == 2026)
        #expect(await server.sent("GET /v1/overview").count >= 3)
    }
}
