import Foundation
import Testing
@testable import LedgerCore

/// The app's models against what the real server sent.
@Suite struct ContractTests {
    @Test func theOverviewIsRead() throws {
        let overview = try fixture("overview", as: Overview.self)
        #expect(overview.waiting.count == 6)
        #expect(overview.waiting.lines.count == 5)
        #expect(overview.waiting.lines[3].fields.amount == "4.80")
        #expect(overview.income.rows.map(\.currency) == ["GBP", "USD"])
        #expect(overview.income.rows[1].byMonth.filter(\.isSomeMoney) == ["1501.00"])
        #expect(overview.income.rows.allSatisfy { $0.byMonth.count == overview.income.months.count })
        #expect(overview.conversions.first?.rate == "0.79")
        #expect(overview.setAside.setAside == "6490.22")
    }

    @Test func theSetAsideIsReadWithItsBands() throws {
        let figures = try fixture("set-aside", as: SetAside.self)
        #expect(figures.buckets.map(\.amount) == ["5015.17", "1475.05"])
        #expect(figures.buckets[0].bands.map(\.basisPoints) == [0, 1700, 3300])
        #expect(figures.buckets[0].bands.last?.to == nil)
        for bucket in figures.buckets { #expect(Message(rawValue: bucket.labelKey) != nil, "\(bucket.labelKey)") }
    }

    @Test func deadlinesHaveNamesNotesAndSources() throws {
        let list = try fixture("deadlines", as: DeadlineList.self).deadlines
        #expect(!list.isEmpty)
        #expect(Set(list.map(\.id)).count == list.count)
        for deadline in list {
            #expect(Message(rawValue: deadline.labelKey) != nil, "\(deadline.labelKey)")
            #expect(Wording(.arabic).whom(deadline) != deadline.appliesWhen, "\(deadline.id)")
            #expect(URL(string: deadline.source.url)?.scheme == "https")
        }
    }

    @Test func pagesSayHowFarTheyAre() throws {
        struct List: Decodable { let documents: [DocumentSummary] }
        #expect(try fixture("documents", as: List.self).documents.map(\.state) == [.unread, .waiting, .waiting])
        let read = try fixture("document", as: DocumentDetail.self), unread = try fixture("document-unread", as: DocumentDetail.self)
        #expect(read.reading?.lines.map { $0.entryId != nil } == [true, false, false, false])
        #expect(read.reading?.trace.first?.stage == "input")
        #expect(unread.reading == nil)
        #expect(unread.fileName == "كشف حساب.pdf")
    }

    @Test func entriesAreReadWithAndWithoutTheNewFields() async throws {
        let server = FakeServer()
        await server.on("GET /v1/entries") { _ in HTTPResponse(status: 200, body: try fixture("entries")) }
        let entries = try await signedIn(server).entries(before: "place").items
        #expect(entries.map(\.replaced) == [false, false, true])
        #expect(entries[1].correctsEntryId == entries[2].entryId)
        #expect(entries[0].isHomeCurrency && !entries[1].isHomeCurrency)
        #expect(entries[1].check == nil && entries[1].fx.reason == nil)
        #expect(await server.requests.first?.query == [URLQueryItem(name: "before", value: "place")])

        var raw = try #require((try JSONSerialization.jsonObject(with: fixture("entries")) as? [String: Any])?["entries"] as? [[String: Any]])[1]
        var fx = try #require(raw["fx"] as? [String: Any])
        fx["reason"] = "The bank used another rate"
        raw["fx"] = fx
        raw["check"] = ["state": "question", "note": NSNull(), "by": "Omar Example", "at": "2026-12-23T12:00:00.000Z"] as [String: Any]
        let entry = try JSONDecoder().decode(Entry.self, from: JSONSerialization.data(withJSONObject: raw))
        #expect(entry.fx.reason == "The bank used another rate")
        #expect(entry.check == Entry.Check(state: .question, note: nil, by: "Omar Example", at: "2026-12-23T12:00:00.000Z"))
    }

    /// Everything the server sends about the sample people, saved by `npm run phone:answers`. A test over
    /// there compares these files with what it sends today.
    @Test(arguments: [Country.EG, .GB, .US]) func everyAnswerAboutTheSamplePeopleIsRead(country: Country) throws {
        struct Answers: Decodable {
            struct Documents: Decodable { let documents: [DocumentSummary]; let next: String? }
            struct Entries: Decodable { let entries: [Entry]; let next: String? }
            let me: Me, accountant: Me
            let overview: Overview
            let setAside: SetAside
            let deadlines: DeadlineList
            let documents: Documents
            let pages: [DocumentDetail]
            let entries: Entries, afterTheAccountantLeft: Entries
            let preview: EntryPreview
            let locked: LockedEntry
            let alike: Asked
            let repeats: LockedEntry
            let removed: Entry
            let invitation: Invitation
            let refusals: [String: Refused]
            let countries: [Place]
            let rules: RuleNotes
            let suggestions: SuggestionList
            let help: HelpAnswer
            let asked: HelpAnswer?, accepted: HelpAnswer?
            let letIn: Invitation?
            let reminders: ReminderChoice, reminded: ReminderChoice
            let rate: Offered, noOffer: Offered
        }
        struct Offered: Decodable { let offer: RateOffer? }
        struct Asked: Decodable { let entries: [Alike] }
        struct Refused: Decodable { struct Detail: Decodable { let code: String }; let error: Detail }
        let all = try fixture("sample-\(country.code)", as: Answers.self)
        #expect(all.me.country == country && all.me.role == .owner && all.accountant.role == .viewer)
        #expect(all.overview.questions == 1 && !all.overview.waiting.lines.isEmpty)
        #expect(all.pages.count == all.documents.documents.count)
        #expect(Set(all.entries.entries.compactMap { $0.check?.state }) == [.checked, .question])
        #expect(all.entries.entries.contains { $0.check?.by != nil })
        #expect(all.afterTheAccountantLeft.entries.contains { $0.check != nil && $0.check?.by == nil })
        #expect(all.entries.entries.contains { $0.fx.reason != nil })
        #expect(all.locked.entryId != nil && all.locked.home != nil)
        #expect(all.alike.entries.contains { $0.entryId == all.locked.entryId && $0.amount == all.locked.amount && $0.page == nil })
        #expect(all.repeats == LockedEntry(entryId: all.locked.entryId, amount: nil, home: nil, rate: nil))
        #expect(all.removed.replaced && all.removed.voided?.reason == "Sample reason" && all.removed.voided?.by == all.me.name)
        #expect(all.entries.entries.allSatisfy { $0.voided == nil })
        for (what, refused) in all.refusals {
            #expect(Problem.refused(code: refused.error.code, retryAfter: nil).text(Wording(.arabic)) != Wording(.arabic)(.errFailed), "\(what)")
        }
        for deadline in all.deadlines.deadlines { #expect(Message(rawValue: deadline.labelKey) != nil, "\(deadline.labelKey)") }
        for bucket in all.setAside.buckets { #expect(Message(rawValue: bucket.labelKey) != nil, "\(bucket.labelKey)") }
        #expect(all.setAside.figure && all.setAside.canChoose && all.preview.hasFigure)
        #expect(all.setAside.buckets.allSatisfy { $0.name != nil } && all.deadlines.deadlines.allSatisfy { $0.name != nil && $0.when != nil })
        #expect(Set(all.deadlines.deadlines.map(\.id)).count == all.deadlines.deadlines.count)
        #expect(!all.rules.sources.isEmpty && !Wording(.arabic, country: country).levelLines(all.setAside).isEmpty)
        #expect(!all.suggestions.standing.isEmpty && all.suggestions.standing.allSatisfy { URL(string: $0.source.url)?.scheme == "https" })
        #expect(all.suggestions.standing.contains { $0.ask != nil })
        #expect(all.reminders == ReminderChoice(daysAhead: nil, web: false) && all.reminded == ReminderChoice(daysAhead: 7, web: false))
        #expect(all.rules.version != nil && all.rules.signed == nil)
        #expect(all.rate.offer?.source == .ecb && all.rate.offer?.through == "EUR" && all.rate.offer?.day == "2026-12-08" && all.noOffer.offer == nil)
        // One person has nobody yet, one was offered somebody, and one has asked nothing.
        let states: [Country: HelpRequest.State] = [.EG: .open, .GB: .offered]
        #expect(all.help.request?.state == states[country] && !all.help.listed)
        if let offered = all.help.request?.accountant { #expect(offered.sample && all.accepted?.request?.state == .accepted && all.letIn?.code.isEmpty == false) }
        if all.help.request == nil { #expect(all.asked?.request?.state == .open) }
        #expect(all.countries.contains { $0.code == country && $0.currency == all.me.homeCurrency })
    }

    @Test func aPageIsAPictureOrText() async throws {
        let server = FakeServer()
        await server.on("GET /v1/documents/d/page") { request in
            request.query.first?.value == "1"
                ? HTTPResponse(status: 200, headers: ["content-type": "image/png"], body: Data([1]))
                : reply(200, "a,b", headers: ["content-type": "text/plain; charset=utf-8"])
        }
        let api = try await signedIn(server)
        #expect(try await api.page(1, of: "d") == .picture(Data([1])))
        #expect(try await api.page(2, of: "d") == .text("a,b"))
    }

    @Test func aRequestWithNoBodyDoesNotClaimToBeJSON() async throws {
        let server = FakeServer()
        await server.on("POST /v1/invitations") { _ in reply(201, #"{"code":"AAAA","expiresAt":"2026-12-30T12:00:00.000Z"}"#) }
        #expect(try await signedIn(server).invite().code == "AAAA")
        #expect(await server.requests.first?.headers["Content-Type"] == nil)
        #expect(await server.requests.first?.body == nil)
    }
}
