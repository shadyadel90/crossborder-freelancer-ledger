import Foundation
import Testing
@testable import LedgerCore

private let proposal = ProposedLine(date: "2026-09-04", description: "Invoice 114", direction: .into, amount: "2400.00", currency: "USD")

@MainActor
private func editor(_ server: FakeServer, _ target: LineEditor.Target = .line(2, extraction: "x"), _ line: ProposedLine? = proposal) async throws -> LineEditor {
    LineEditor(target: target, proposal: line, homeCurrency: "GBP", api: try await signedIn(server), changed: {})
}

private func rate(in request: HTTPRequest?) throws -> [String: String]? { try jsonObject(request)["rate"] as? [String: String] }

private let offered = #"{"offer":{"rate":"0.64","source":"treasury","name":"US Treasury","day":"2026-06-30","quarterly":true,"through":null},"reason":null}"#

@MainActor
@Suite struct LineEditorTests {
    @Test func aBlankFieldIsSentAsNullAndNoRateIsInvented() async throws {
        let server = FakeServer()
        await server.on("POST /v1/preview") { _ in refusal(422, "BAD_DATE") }
        let editor = try await editor(server, .byHand, nil)
        await editor.confirm()
        let sent = try jsonObject(await server.requests.first)
        #expect(Set(sent.keys) == ["date", "description", "direction", "amount", "currency"])
        #expect(sent["date"] is NSNull && sent["direction"] is NSNull && sent["amount"] is NSNull && sent["currency"] is NSNull)
        #expect(sent["description"] as? String == "")
        #expect(editor.phase == .editing)
        #expect(editor.problem == .refused(code: "BAD_DATE", retryAfter: nil))
    }

    @Test func lockingSendsWhatWasConfirmedToTheRightLine() async throws {
        let server = FakeServer()
        await server.on("POST /v1/preview") { _ in HTTPResponse(status: 200, body: try fixture("preview")) }
        await server.on("POST /v1/extractions/x/lines/2/lock") { _ in HTTPResponse(status: 201, body: try fixture("locked")) }
        let editor = try await editor(server)
        editor.rate = "٠٫٧٩"
        editor.rateSource = " SAMPLE "
        await editor.confirm()
        guard case .confirmed(_, let preview) = editor.phase else { Issue.record("not confirmed: \(editor.phase)"); return }
        #expect(preview.home == Money("1896.00", "GBP"))
        // Nothing may slip in between what the person saw and what is locked.
        editor.amount = "9999.00"
        await editor.lock()
        let shown = try jsonObject(await server.sent("POST /v1/preview").first), locked = try jsonObject(await server.requests.last)
        #expect(locked["amount"] as? String == "2400.00")
        #expect(NSDictionary(dictionary: shown).isEqual(to: locked))
        #expect(try rate(in: await server.requests.last) == ["rate": "0.79", "source": "SAMPLE", "asOf": "2026-09-04"])
        #expect(editor.phase == .locked(try fixture("locked", as: LockedEntry.self)))
    }

    @Test func aDifferentRateAsksForAReasonAndSendsIt() async throws {
        let server = FakeServer()
        await server.on("POST /v1/preview") { _ in HTTPResponse(status: 200, body: try fixture("preview")) }
        await server.on("POST /v1/extractions/x/lines/2/lock") { request in
            let rate = try jsonObject(request)["rate"] as? [String: String]
            return rate?["reason"] == nil ? refusal(422, "RATE_REASON") : HTTPResponse(status: 201, body: try fixture("locked"))
        }
        let editor = try await editor(server)
        editor.rate = "0.79"
        editor.rateSource = "SAMPLE"
        editor.reason = "typed before anyone asked"
        await editor.confirm()
        await editor.lock()
        #expect(editor.needsReason)
        #expect(editor.problem?.code == "RATE_REASON")
        #expect(try rate(in: await server.requests.last)?["reason"] == nil)
        editor.reason = " The bank used another rate "
        await editor.lock()
        #expect(try rate(in: await server.requests.last)?["reason"] == "The bank used another rate")
        guard case .locked = editor.phase else { Issue.record("not locked"); return }
    }

    @Test(arguments: [(LineEditor.Target.byHand, "POST /v1/entries"), (.line(2, extraction: "x"), "POST /v1/extractions/x/lines/2/lock")])
    func afterALostAnswerASecondTryFindsTheEntryThere(target: LineEditor.Target, route: String) async throws {
        let server = FakeServer()
        await server.on("POST /v1/preview") { _ in HTTPResponse(status: 200, body: try fixture("preview")) }
        await server.on(route) { _ in throw TransportFailure.noReply }
        let editor = try await editor(server, target)
        editor.rate = "0.79"
        await editor.confirm()
        await editor.lock()
        #expect(await server.sent(route).count == 1)
        #expect(editor.problem == .noReply)
        #expect(editor.mayBeLocked)
        guard case .confirmed = editor.phase else { Issue.record("lost the confirmation"); return }

        await server.on(route) { _ in refusal(409, "ALREADY_DONE") }
        await editor.lock()
        let tries = await server.sent(route)
        #expect(try NSDictionary(dictionary: jsonObject(tries[0])).isEqual(to: jsonObject(tries[1])))
        #expect(!editor.mayBeLocked && editor.problem == nil)
        guard case .locked(let entry) = editor.phase else { Issue.record("not locked"); return }
        #expect(entry.home == Money("1896.00", "GBP") && entry.entryId == nil)
    }

    @Test func aChangeAfterALostAnswerIsNotShownAsSaved() async throws {
        let server = FakeServer()
        await server.on("POST /v1/preview") { _ in HTTPResponse(status: 200, body: try fixture("preview")) }
        await server.on("POST /v1/entries") { _ in throw TransportFailure.noReply }
        let editor = try await editor(server, .byHand)
        editor.rate = "0.79"
        await editor.confirm()
        await editor.lock()
        editor.change()
        editor.amount = "2500.00"
        await editor.confirm()
        await server.on("POST /v1/entries") { _ in refusal(409, "ALREADY_DONE") }
        await editor.lock()
        #expect(editor.problem?.code == "FIRST_SAVED")
        guard case .confirmed = editor.phase else { Issue.record("shown as saved"); return }
    }

    @Test func eachEntryByHandHasAKeyOfItsOwn() async throws {
        let server = FakeServer()
        await server.on("POST /v1/preview") { _ in HTTPResponse(status: 200, body: try fixture("preview")) }
        await server.on("POST /v1/entries") { _ in HTTPResponse(status: 201, body: try fixture("locked")) }
        for _ in 1...2 {
            let editor = try await editor(server, .byHand)
            editor.rate = "0.79"
            await editor.confirm()
            await editor.lock()
        }
        let keys = try await server.sent("POST /v1/entries").compactMap { try jsonObject($0)["key"] as? String }
        #expect(Set(keys).count == 2)
        #expect(keys.allSatisfy { $0 == $0.lowercased() && UUID(uuidString: $0) != nil })
        #expect(try jsonObject(await server.sent("POST /v1/preview").first)["key"] == nil)
    }

    @Test func noConnectionAtAllIsNotAPossibleEntry() async throws {
        let server = FakeServer()
        await server.on("POST /v1/preview") { _ in HTTPResponse(status: 200, body: try fixture("preview")) }
        await server.on("POST /v1/entries") { _ in throw TransportFailure.notSent }
        let editor = try await editor(server, .byHand)
        editor.rate = "0.79"
        await editor.confirm()
        await editor.lock()
        #expect(editor.problem == .offline)
        #expect(!editor.mayBeLocked)
    }

    @Test func onlyWhatTheReaderCopiedIsBlue() async throws {
        let editor = try await editor(FakeServer(), .byHand, ProposedLine(date: "2026-13-40", description: "Fee", direction: nil, amount: "4.80", currency: "GBP"))
        #expect(editor.isCopied(.amount) && editor.isCopied(.currency) && editor.isCopied(.description))
        // A date that does not exist is left for the person, not shown as copied.
        #expect(editor.date == nil && !editor.isCopied(.date) && !editor.isCopied(.direction))
        editor.amount = "4.90"
        #expect(!editor.isCopied(.amount))
        #expect(!editor.needsRate)
        editor.currency = "EUR"
        #expect(editor.needsRate)
    }

    @Test func aPublishedRateFillsTheFieldsOnlyOnAPressAndIsStillConfirmed() async throws {
        let server = FakeServer()
        await server.on("GET /v1/rates") { _ in reply(200, offered) }
        await server.on("POST /v1/preview") { _ in HTTPResponse(status: 200, body: try fixture("preview")) }
        let editor = try await editor(server)
        await editor.findRate()
        await editor.findRate()
        let asked = await server.sent("GET /v1/rates")
        #expect(asked.map(\.query) == [[URLQueryItem(name: "from", value: "USD"), URLQueryItem(name: "to", value: "GBP"), URLQueryItem(name: "day", value: "2026-09-04")]])
        #expect(editor.offer == RateOffer(rate: "0.64", source: .treasury, name: "US Treasury", day: "2026-06-30", quarterly: true, through: nil))
        #expect(editor.rate.isEmpty && editor.rateSource.isEmpty && editor.rateDay == nil && !editor.holdsOffer)

        editor.takeOffer()
        #expect(editor.rate == "0.64" && editor.rateSource == "US Treasury" && editor.rateDay?.text == "2026-06-30" && editor.holdsOffer)
        #expect(editor.phase == .editing)
        #expect(await server.sent("POST /v1/preview").isEmpty)
        editor.rate = "0.65"
        #expect(!editor.holdsOffer)
        await editor.confirm()
        #expect(try rate(in: await server.requests.last) == ["rate": "0.65", "source": "US Treasury", "asOf": "2026-06-30"])
        guard case .confirmed = editor.phase else { Issue.record("not confirmed"); return }
    }

    @Test func aRateThatComesAfterTheDayOrTheCurrencyChangedIsDropped() async throws {
        for changesDay in [true, false] {
            let server = FakeServer(), gate = Gate()
            await server.on("GET /v1/rates") { _ in
                await gate.pass()
                return reply(200, offered)
            }
            let editor = try await editor(server)
            let slow = Task { await editor.findRate() }
            await gate.someoneIsWaiting()
            if changesDay { editor.date = Day("2026-09-05") } else { editor.currency = "EUR" }
            await gate.open()
            await slow.value
            #expect(editor.offer == nil)

            await editor.findRate()
            #expect(editor.offer != nil)
            editor.date = Day("2026-09-06")
            #expect(editor.offer == nil)
        }
    }

    @Test func withoutAPublishedRateNothingIsSaid() async throws {
        let answers: [FakeServer.Answer] = [
            { _ in reply(200, #"{"offer":null,"reason":"NO_RATE"}"#) }, { _ in refusal(422, "FUTURE_DATE") }, { _ in refusal(404, "NOT_FOUND") },
            { _ in reply(200, "<p>") }, { _ in throw TransportFailure.notSent }, { _ in throw TransportFailure.noReply },
        ]
        for answer in answers {
            let server = FakeServer()
            await server.on("GET /v1/rates", answer)
            let editor = try await editor(server)
            await editor.findRate()
            editor.takeOffer()
            #expect(await server.sent("GET /v1/rates").count == 1)
            #expect(editor.offer == nil && editor.problem == nil && editor.rate.isEmpty && !editor.isBusy && editor.phase == .editing)
        }
    }

    @Test func aRateIsLookedForOnlyWhenOneHasToBeTyped() async throws {
        let server = FakeServer()
        let editor = try await editor(server, .line(2, extraction: "x"), ProposedLine(date: "2026-09-04", description: "Fee", direction: .out, amount: "4.80", currency: "GBP"))
        await editor.findRate()
        #expect(await server.requests.isEmpty)
        editor.currency = "USD"
        #expect(editor.rateQuestion != nil)
        editor.date = nil
        #expect(editor.rateQuestion == nil)

        struct List: Decodable { let entries: [Entry] }
        let entries = try fixture("entries", as: List.self).entries
        let old = try #require(entries.first(where: { !$0.isHomeCurrency }))
        let correction = try await self.correction(of: old, server)
        #expect(correction.rateQuestion == nil)
        correction.date = Day("2026-01-02")
        #expect(correction.rateQuestion != nil)
    }

    private func correction(of entry: Entry, _ server: FakeServer) async throws -> LineEditor { try await editor(server, .entry(entry), nil) }
}
