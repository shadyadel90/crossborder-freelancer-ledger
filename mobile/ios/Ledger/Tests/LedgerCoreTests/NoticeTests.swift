import Foundation
import Testing
@testable import LedgerCore

private let cairo = TimeZone(identifier: "Africa/Cairo")!, english = Wording(.english, country: .GB)
private func moment(_ text: String) -> Date { Instant.date(from: text)! }

private func duty(_ id: String, _ date: String) throws -> Deadline {
    try JSONDecoder().decode(Deadline.self, from: Data(#"""
    {"id":"\#(id)","labelKey":"cal.title","name":{"en":"File \#(id)","ar":"قدّم \#(id)"},"taxYear":2026,"date":"\#(date)","source":{"title":"t","publisher":"p","url":"https://example.test","checkedOn":"2026-12-01"}}
    """#.utf8))
}

@Suite struct NoticePlanTests {
    /// Ten in the morning in Cairo.
    private let now = moment("2026-12-23T08:00:00Z")

    private func plan(_ dates: [Deadline], _ days: Int?, _ wording: Wording = english, told: Set<String> = []) -> [LocalNotice] {
        NoticePlan.notices(for: dates, daysAhead: days, wording: wording, now: now, zone: cairo, told: told)
    }

    @Test func aNoticeHasTheDutyAndItsDateAndNoAmount() throws {
        let dates = [try duty("a", "2027-01-31")]
        #expect(plan(dates, 7) == [LocalNotice(id: "a|2027-01-31|7", day: Day("2027-01-24")!, title: "File a", text: "31 Jan 2027")])
        #expect(plan(dates, nil).isEmpty)
    }

    @Test func nothingIsInThePast() throws {
        let dates = [try duty("gone", "2026-12-22"), try duty("today", "2026-12-23"), try duty("near", "2026-12-25"), try duty("far", "2027-03-31")]
        for days in NoticePlan.choices {
            let all = plan(dates, days)
            #expect(all.map(\.title) == ["File near", "File far"])
            #expect(all.allSatisfy { $0.day.moment(hour: NoticePlan.hour, in: cairo) > now })
        }
        // The chosen day is behind, so it comes tomorrow and not never.
        #expect(plan(dates, 30).first?.day.text == "2026-12-24")
        #expect(plan(dates, 30, told: ["near|2026-12-25|30"]).map(\.title) == ["File far"])
    }

    @Test func beforeNineTodayStillCounts() throws {
        let early = NoticePlan.notices(for: [try duty("a", "2026-12-23")], daysAhead: 1, wording: english, now: moment("2026-12-23T06:59:00Z"), zone: cairo)
        #expect(early.first?.day.text == "2026-12-23")
        #expect(early.first?.day.moment(hour: 9, in: cairo) == moment("2026-12-23T07:00:00Z"))
    }

    @Test func theNearestComeFirstAndIOSKeepsAllOfThem() throws {
        let many = try (0..<100).map { try duty("d\($0)", Day("2027-02-01")!.adding(99 - $0).text) }
        let all = plan(many + many, 7)
        #expect(all.count == NoticePlan.limit && NoticePlan.limit < 64)
        #expect(Set(all.map(\.id)).count == all.count)
        #expect(all.first?.title == "File d99" && all.map(\.day) == all.map(\.day).sorted())
    }

    @Test func otherDaysAndAnotherLanguageMakeOtherNotices() throws {
        let dates = [try duty("a", "2027-01-31")], arabic = Wording(.arabic, country: .EG)
        #expect(plan(dates, 1).first?.day.text == "2027-01-30" && plan(dates, 14).first?.day.text == "2027-01-17")
        #expect(Set(NoticePlan.choices.compactMap { plan(dates, $0).first?.id }).count == NoticePlan.choices.count)
        let said = try #require(plan(dates, 7, arabic).first)
        #expect(said.title == "قدّم a" && said.text == arabic.date("2027-01-31") && said.id == plan(dates, 7).first?.id)
    }
}

/// Stands in for iOS.
private actor FakeBell: NoticeBell {
    var allows: Bool
    private(set) var rung: [[LocalNotice]] = []
    private(set) var asked = 0
    init(allows: Bool = true) { self.allows = allows }
    func isAllowed() async -> Bool { allows }
    func ask() async -> Bool { asked += 1; return allows }
    func set(_ notices: [LocalNotice]) async { rung.append(notices) }
}

@MainActor
@Suite struct ReminderStoreTests {
    private let settings = MemorySettings()

    private func open(_ server: FakeServer, _ bell: FakeBell) async -> AppModel {
        let me = Me(email: "mona@example.test", name: "Mona Example", role: .owner, country: .GB, region: "eu-central", homeCurrency: "GBP")
        await server.on("GET /v1/deadlines") { _ in
            reply(200, #"{"today":"2027-01-15","deadlines":[{"id":"a","labelKey":"cal.title","name":{"en":"File it","ar":"قدّمه"},"taxYear":2026,"date":"2027-03-31","source":{"title":"t","publisher":"p","url":"https://example.test","checkedOn":"2026-12-01"}}]}"#)
        }
        await server.on("GET /v1/reminders") { _ in reply(200, #"{"daysAhead":null,"web":true,"calendar":null}"#) }
        await server.on("PUT /v1/reminders") { request in
            let sent = try JSONDecoder().decode(ReminderChoice.self, from: request.body ?? Data())
            return reply(200, #"{"daysAhead":\#(sent.daysAhead ?? 0),"web":\#(sent.web),"calendar":null}"#)
        }
        await server.on("DELETE /v1/sessions") { _ in reply(204) }
        let app = AppModel(transport: server, vault: MemoryVault(stored(me: me)), settings: settings, systemLanguages: ["en"], bell: bell, now: { start }) { _ in MemoryOutboxStore() }
        await app.start()
        return app
    }

    @Test func theSwitchStartsOffAndAsksOnlyWhenItIsTurnedOn() async throws {
        let server = FakeServer(), bell = FakeBell(), app = await open(server, bell), reminders = try #require(app.workspace).reminders
        await reminders.wake()
        #expect(await server.sent("GET /v1/reminders").isEmpty)
        await reminders.refresh()
        #expect(!reminders.isOn)
        #expect(await bell.asked == 0)
        #expect(await bell.rung.isEmpty)
        await reminders.turn(true)
        #expect(reminders.isOn && settings.givesNotices && reminders.choice.value?.daysAhead == 7)
        #expect(await bell.rung.last?.map(\.id) == ["a|2027-03-31|7"])
        // The web app's own choice goes back as it was.
        #expect(try jsonObject(await server.sent("PUT /v1/reminders").first)["web"] as? Bool == true)
        await reminders.choose(days: 30)
        #expect(await bell.rung.last?.map(\.id) == ["a|2027-03-31|30"])
        app.language = .arabic
        await reminders.setAgain()
        #expect(await bell.rung.last?.map(\.title) == ["قدّمه"])
        await reminders.turn(false)
        #expect(!reminders.isOn)
        #expect(await bell.rung.last?.isEmpty == true)
    }

    @Test func aRefusalPutsTheSwitchBack() async throws {
        let server = FakeServer(), bell = FakeBell(allows: false), app = await open(server, bell), reminders = try #require(app.workspace).reminders
        await reminders.refresh()
        await reminders.turn(true)
        #expect(!reminders.isOn && reminders.isRefused && !settings.givesNotices)
        #expect(await server.sent("PUT /v1/reminders").isEmpty)
    }

    @Test func signingOutTakesEveryNoticeAway() async throws {
        let server = FakeServer(), bell = FakeBell(), app = await open(server, bell), reminders = try #require(app.workspace).reminders
        await reminders.refresh()
        await reminders.turn(true)
        await app.signOut()
        #expect(await bell.rung.last?.isEmpty == true)
        #expect(!settings.givesNotices && settings.noticeTimes.isEmpty)
        let before = await bell.rung.count
        await reminders.refresh()
        #expect(await bell.rung.count == before)
    }
}

@MainActor
@Suite struct HelpTests {
    private func open(_ server: FakeServer) async throws -> Workspace {
        let app = AppModel(transport: server, vault: MemoryVault(stored(me: Me(email: "mona@example.test", name: "Mona Example", role: .owner, country: .GB, region: "eu-central", homeCurrency: "GBP"))),
                           settings: MemorySettings(), systemLanguages: ["en"], now: { start }) { _ in MemoryOutboxStore() }
        await app.start()
        return try #require(app.workspace)
    }

    /// The part of the saved answers with this name.
    private func saved(_ name: String, _ country: String = "GB") throws -> HTTPResponse {
        let all = try JSONSerialization.jsonObject(with: fixture("sample-\(country)")) as? [String: Any]
        return HTTPResponse(status: 200, body: try JSONSerialization.data(withJSONObject: try #require(all?[name])))
    }

    @Test func aSuggestionIsPutAwayForItsYear() async throws {
        let server = FakeServer(), list = try saved("suggestions")
        await server.on("GET /v1/suggestions") { _ in list }
        let workspace = try await open(server)
        await workspace.suggestions.load()
        let all = try #require(workspace.suggestions.value?.standing), first = try #require(all.first)
        #expect(await workspace.putAway(first) == .refused(code: "NOT_FOUND", retryAfter: nil))
        #expect(workspace.suggestions.value?.standing.count == all.count)
        await server.on("POST /v1/suggestions/\(first.id)/away") { _ in reply(204) }
        #expect(await workspace.putAway(first) == nil)
        #expect(workspace.suggestions.value?.standing.map(\.id) == all.dropFirst().map(\.id))
        #expect(await server.requests.last?.query == [URLQueryItem(name: "taxYear", value: "2026")])
    }

    @Test func theOfferedAccountantIsLetInWithACode() async throws {
        let server = FakeServer(), offered = try saved("help"), code = try saved("letIn")
        await server.on("GET /v1/help") { _ in offered }
        let workspace = try await open(server)
        await workspace.help.load()
        let request = try #require(workspace.help.value?.request), accountant = try #require(request.accountant)
        await server.on("POST /v1/help/\(request.id)/accept") { _ in refusal(409, "HELP_STEP") }
        guard case .failure(let problem) = await workspace.letIn(accountant) else { Issue.record("Nobody may be let in"); return }
        #expect(problem.text(Wording(.english)) == Wording(.english)(.errHelpStep))
        #expect(await server.sent("GET /v1/help").count == 2)
        await server.on("POST /v1/help/\(request.id)/accept") { _ in code }
        guard case .success(let invitation) = await workspace.letIn(accountant) else { Issue.record("There is no code"); return }
        #expect(!invitation.code.isEmpty && workspace.help.value?.request?.state == .accepted)
        #expect(try jsonObject(await server.requests.last)["accountantId"] as? String == accountant.id)
        await server.on("POST /v1/help/\(request.id)/close") { _ in reply(204) }
        #expect(await workspace.closeHelp() == nil)
        #expect(workspace.help.value?.request == nil)
    }

    @Test func aQuestionThatDidNotArriveIsNotKept() async throws {
        let server = FakeServer(), workspace = try await open(server)
        await server.on("POST /v1/help") { _ in throw TransportFailure.notSent }
        #expect(await workspace.ask("  What about VAT? ", language: .english) == .offline)
        #expect(try jsonObject(await server.requests.last) as? [String: String] == ["question": "What about VAT?", "language": "en"])
        #expect(workspace.capture.items.isEmpty)
    }

    @Test func aSignatureNamesTheAccountantAndTheVersion() throws {
        let rules = try JSONDecoder().decode(RuleNotes.self, from: Data(#"{"sources":[],"open":[],"version":"2026.1","signed":{"name":"Sample accountant","licence":"SAMPLE-1","on":"2026-12-20","sample":true}}"#.utf8))
        let line = Wording(.english, country: .GB).signed(try #require(rules.signed), version: try #require(rules.version))
        #expect(line.contains("Sample accountant") && line.contains("20 Dec 2026") && line.contains("2026.1"))
        #expect(try JSONDecoder().decode(RuleNotes.self, from: Data(#"{"sources":[],"open":[]}"#.utf8)).signed == nil)
    }
}
