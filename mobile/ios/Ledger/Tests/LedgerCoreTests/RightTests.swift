import Foundation
import Testing
@testable import LedgerCore

private let line = ProposedLine(date: "2026-12-10", description: "Oxbow Lane Ltd", direction: .into, amount: "100.00", currency: "GBP")
private let lineRoute = "POST /v1/extractions/x/lines/0/lock"

private func entries() throws -> [Entry] {
    struct List: Decodable { let entries: [Entry] }
    return try fixture("entries", as: List.self).entries
}

/// The question of the server, with one entry for each id.
private func question(_ ids: String...) -> HTTPResponse {
    let found = ids.map { id in
        #"{"entryId":"\#(id)","date":"2026-12-09","description":"Oxbow Lane Ltd","direction":"in","amount":{"amount":"100.00","currency":"GBP"},"home":{"amount":"100.00","currency":"GBP"},"page":{"documentId":"d","fileName":"payout.pdf","kind":"payout"}}"#
    }
    return reply(409, #"{"error":{"code":"SAME_PAYMENT","message":"for a person"},"entries":[\#(found.joined(separator: ","))]}"#)
}

@MainActor
private func editor(_ server: FakeServer, _ target: LineEditor.Target) async throws -> LineEditor {
    await server.on("POST /v1/preview") { _ in HTTPResponse(status: 200, body: try fixture("preview")) }
    var proposal: ProposedLine?
    if case .line = target { proposal = line }
    let editor = LineEditor(target: target, proposal: proposal, homeCurrency: "GBP", sameReason: "The same payment as another entry", api: try await signedIn(server), changed: {})
    if target == .byHand {
        editor.date = Day("2026-12-10")
        editor.description = "Oxbow Lane Ltd"
        editor.direction = .into
        editor.amount = "100.00"
        editor.currency = "GBP"
    }
    return editor
}

/// Any field of an entry, and the question before one payment counts twice.
@MainActor
@Suite struct RightTests {
    @Test func aCorrectionStartsFromTheEntryAndSendsOnlyWhatIsDifferent() async throws {
        let server = FakeServer(), entry = try entries()[0], route = "POST /v1/entries/\(entry.entryId)/correct"
        let editor = try await editor(server, .entry(entry))
        #expect(editor.date?.text == "2026-12-01" && editor.description == "Large project" && editor.direction == .into)
        #expect(editor.amount == "38000.00" && editor.currency == "GBP" && !editor.needsRate && editor.isCorrection)
        await editor.confirm()
        #expect(editor.problem?.code == "NOTHING_CHANGED")
        #expect(await server.requests.isEmpty)

        editor.description = " Small project "
        editor.direction = .out
        await editor.confirm()
        await server.on(route) { _ in HTTPResponse(status: 201, body: try fixture("locked")) }
        await editor.lock()
        await editor.lock()
        let sent = await server.sent(route)
        #expect(sent.count == 1)
        let body = try jsonObject(sent.first)
        #expect(Set(body.keys) == ["description", "direction"])
        #expect(body["description"] as? String == "Small project" && body["direction"] as? String == "out")
        #expect(editor.phase == .locked(try fixture("locked", as: LockedEntry.self)))
    }

    @Test func aRateStaysWithItsDayAndCurrency() async throws {
        let entry = try entries()[1], editor = try await editor(FakeServer(), .entry(entry))
        #expect(editor.rate == "0.79" && editor.rateSource == "SAMPLE" && editor.shownRateDay?.text == "2026-09-04")
        editor.date = Day("2026-09-05")
        #expect(editor.rate.isEmpty && editor.rateSource.isEmpty && editor.shownRateDay?.text == "2026-09-05")
        editor.date = Day("2026-09-04")
        #expect(editor.rate == "0.79")
        editor.currency = "EUR"
        #expect(editor.rate.isEmpty && editor.needsRate)
        editor.currency = "GBP"
        #expect(!editor.needsRate)

        var input = EntryInput(entry)
        input.amount = "7.00"
        var fixes = EntryFixes()
        fixes.amount = "7.00"
        #expect(input.fixes(of: entry) == fixes)
        // Another day has to bring a rate, also when it is the same number.
        input.date = "2026-09-05"
        (fixes.date, fixes.rate) = ("2026-09-05", input.rate)
        #expect(input.fixes(of: entry) == fixes && fixes.rate?.rate == "0.79")
    }

    @Test(arguments: [(LineEditor.Target.line(0, extraction: "x"), lineRoute), (.byHand, "POST /v1/entries")])
    func aPaymentThatLooksLikeAnotherWaitsForAnAnswer(target: LineEditor.Target, route: String) async throws {
        let server = FakeServer(), editor = try await editor(server, target)
        await server.on(route) { _ in question("a", "b") }
        await editor.confirm()
        await editor.lock()
        #expect(editor.alike.map(\.entryId) == ["a", "b"] && editor.alike.first?.page?.fileName == "payout.pdf")
        #expect(editor.problem == nil && !editor.mayBeLocked)
        // Only an answer goes on from here, and only about an entry that was shown.
        await editor.lock()
        await editor.same(as: "z")
        #expect(await server.sent(route).count == 1)

        await server.on(route) { _ in question("c") }
        await editor.another()
        #expect(editor.alike.map(\.entryId) == ["c"])
        await server.on(route) { _ in HTTPResponse(status: 201, body: try fixture("locked")) }
        async let first: Void = editor.another()
        async let second: Void = editor.another()
        _ = await (first, second)
        let sent = await server.sent(route)
        #expect(sent.count == 3)
        #expect(try jsonObject(sent[1])["notSameAs"] as? [String] == ["a", "b"])
        var last = try jsonObject(sent[2])
        let said = last.removeValue(forKey: "notSameAs") as? [String]
        #expect(said == ["a", "b", "c"])
        // The rest is what was sent first, with the same key for one by hand.
        #expect(try NSDictionary(dictionary: last).isEqual(to: jsonObject(sent[0])))
        #expect((last["key"] != nil) == (target == .byHand))
        #expect(editor.phase == .locked(try fixture("locked", as: LockedEntry.self)))
    }

    @Test(arguments: [(LineEditor.Target.line(0, extraction: "x"), lineRoute), (.byHand, "POST /v1/entries")])
    func theSamePaymentAddsNothing(target: LineEditor.Target, route: String) async throws {
        let server = FakeServer(), editor = try await editor(server, target)
        await server.on(route) { _ in question("a") }
        await editor.confirm()
        await editor.lock()
        await server.on(route) { _ in reply(201, #"{"entryId":"a","repeats":true}"#) }
        await editor.same(as: "a")
        await editor.same(as: "a")
        let sent = await server.sent(route)
        #expect(sent.count == 2)
        #expect(try jsonObject(sent[1])["sameAs"] as? String == "a")
        #expect(editor.phase == .same("a"))
    }

    @Test func aCorrectionIsAskedAboutTooAndTheSamePaymentRemovesTheEntry() async throws {
        let entry = try entries()[0], correct = "POST /v1/entries/\(entry.entryId)/correct", void = "POST /v1/entries/\(entry.entryId)/void"
        for isSame in [true, false] {
            let server = FakeServer(), editor = try await editor(server, .entry(entry))
            editor.amount = "100.00"
            await server.on(correct) { _ in question("a") }
            await server.on(void) { _ in reply(201, "{}") }
            await editor.confirm()
            await editor.lock()
            await server.on(correct) { _ in HTTPResponse(status: 201, body: try fixture("locked")) }
            if isSame { await editor.same(as: "a") } else { await editor.another() }
            let corrections = await server.sent(correct), removals = await server.sent(void)
            #expect(corrections.count == (isSame ? 1 : 2) && removals.count == (isSame ? 1 : 0))
            if isSame {
                #expect(try jsonObject(removals.first)["reason"] as? String == "The same payment as another entry")
                #expect(editor.phase == .same("a"))
            } else {
                let body = try jsonObject(corrections.last)
                #expect(Set(body.keys) == ["amount", "notSameAs"] && body["notSameAs"] as? [String] == ["a"])
                guard case .locked = editor.phase else { Issue.record("not locked"); return }
            }
        }
    }

    @Test func anAnswerThatGotNoReplyCanBeSentAgain() async throws {
        let server = FakeServer(), editor = try await editor(server, .line(0, extraction: "x"))
        await server.on(lineRoute) { _ in question("a") }
        await editor.confirm()
        await editor.lock()
        await server.on(lineRoute) { _ in throw TransportFailure.notSent }
        await editor.another()
        #expect(editor.problem == .offline && editor.alike.map(\.entryId) == ["a"])
        await server.on(lineRoute) { _ in throw TransportFailure.noReply }
        await editor.another()
        #expect(editor.problem == .noReply && editor.alike.map(\.entryId) == ["a"] && editor.mayBeLocked)
        await server.on(lineRoute) { _ in refusal(409, "ALREADY_DONE") }
        await editor.another()
        let sent = await server.sent(lineRoute)
        #expect(sent.count == 4)
        #expect(try NSDictionary(dictionary: jsonObject(sent[1])).isEqual(to: jsonObject(sent[3])))
        guard case .locked = editor.phase else { Issue.record("not locked"); return }
    }

    @Test func anotherAnswerThanTheOneThatArrivedIsNotShownAsSaved() async throws {
        let server = FakeServer(), editor = try await editor(server, .line(0, extraction: "x"))
        await server.on(lineRoute) { _ in question("a") }
        await editor.confirm()
        await editor.lock()
        await server.on(lineRoute) { _ in throw TransportFailure.noReply }
        await editor.another()
        await server.on(lineRoute) { _ in refusal(409, "ALREADY_DONE") }
        await editor.same(as: "a")
        #expect(editor.problem?.code == "FIRST_SAVED")
        guard case .confirmed = editor.phase else { Issue.record("shown as saved"); return }
    }

    @Test func aCorrectionThatGotNoReplyIsLookedUpInTheLedger() async throws {
        // In the saved list the second entry corrects the third.
        let all = try entries(), old = all[2], route = "POST /v1/entries/\(old.entryId)/correct"
        for isThere in [true, false] {
            let server = FakeServer(), editor = try await editor(server, .entry(old))
            editor.amount = "1900.00"
            await server.on(route) { _ in throw TransportFailure.noReply }
            await editor.confirm()
            await editor.lock()
            #expect(editor.mayBeLocked)
            // Its own correction looks like the same payment, so the server may ask about that one.
            await server.on(route) { _ in question("a") }
            await server.on("GET /v1/entries") { _ in isThere ? HTTPResponse(status: 200, body: try fixture("entries")) : reply(200, #"{"entries":[],"next":null}"#) }
            await editor.lock()
            #expect(await server.sent(route).count == 2)
            if isThere {
                #expect(editor.phase == .locked(LockedEntry(entryId: all[1].entryId, amount: all[1].amount, home: all[1].home, rate: "0.79")))
                #expect(editor.alike.isEmpty)
            } else {
                #expect(editor.alike.map(\.entryId) == ["a"])
            }
        }
    }

    @Test func anEntryIsNotRemovedAfterACorrectionThatArrived() async throws {
        let old = try entries()[2], correct = "POST /v1/entries/\(old.entryId)/correct"
        let server = FakeServer(), editor = try await editor(server, .entry(old))
        editor.amount = "1900.00"
        await server.on(correct) { _ in question("a") }
        await editor.confirm()
        await editor.lock()
        await server.on(correct) { _ in throw TransportFailure.noReply }
        await editor.another()
        await server.on("GET /v1/entries") { _ in HTTPResponse(status: 200, body: try fixture("entries")) }
        await editor.same(as: "a")
        #expect(await server.sent("POST /v1/entries/\(old.entryId)/void").isEmpty)
        #expect(editor.problem?.code == "FIRST_SAVED")
    }

    @Test func aRemovalThatGotNoReplyIsKnownTheSecondTime() async throws {
        let entry = try entries()[0], void = "POST /v1/entries/\(entry.entryId)/void"
        let server = FakeServer(), editor = try await editor(server, .entry(entry))
        editor.amount = "100.00"
        await server.on("POST /v1/entries/\(entry.entryId)/correct") { _ in question("a") }
        await server.on("GET /v1/entries") { _ in reply(200, #"{"entries":[],"next":null}"#) }
        await server.on(void) { _ in throw TransportFailure.noReply }
        await editor.confirm()
        await editor.lock()
        await editor.same(as: "a")
        #expect(editor.problem == .noReply)
        await server.on(void) { _ in refusal(409, "ALREADY_VOIDED") }
        await editor.same(as: "a")
        #expect(await server.sent(void).count == 2)
        #expect(editor.phase == .same("a") && editor.problem == nil)
    }

    @Test func changingALineTakesTheQuestionAway() async throws {
        let server = FakeServer(), editor = try await editor(server, .line(0, extraction: "x"))
        await server.on(lineRoute) { _ in question("a") }
        await editor.confirm()
        await editor.lock()
        editor.change()
        #expect(editor.alike.isEmpty && editor.phase == .editing)
        await editor.another()
        #expect(await server.sent(lineRoute).count == 1)
    }
}
