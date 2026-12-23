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
            #expect(Wording(.arabic).ruleNote(deadline.appliesWhen) != deadline.appliesWhen, "\(deadline.appliesWhen)")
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
