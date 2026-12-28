import Foundation
import Testing
@testable import LedgerCore

private struct Row: Identifiable, Sendable, Equatable { let id: Int; var word = "" }
private let owner = Me(email: "mona@example.test", name: "Mona Example", role: .owner, country: .GB, region: "eu-central", homeCurrency: "GBP")

@MainActor
private func app(_ server: FakeServer, _ vault: any SessionVault, settings: MemorySettings = MemorySettings(), outbox: any OutboxStore = MemoryOutboxStore()) -> AppModel {
    AppModel(transport: server, vault: vault, settings: settings, systemLanguages: ["ar-EG"], now: { start }) { _ in outbox }
}

@MainActor
@Suite struct StoreTests {
    @Test func aFailedRefreshKeepsWhatWasThere() async {
        let answers = Log<Int>()
        let loader = Loader<Int> {
            await answers.add(1)
            if await answers.items.count > 1 { throw APIFailure.offline }
            return 7
        }
        await loader.load()
        #expect(loader.value == 7 && loader.problem == nil)
        await loader.load()
        #expect(loader.value == 7 && loader.problem == .offline && !loader.isLoading)
    }

    @Test func aSlowOldAnswerDoesNotReplaceANewOne() async {
        let calls = Log<Int>(), gate = Gate()
        let loader = Loader<String> {
            await calls.add(1)
            if await calls.items.count == 1 {
                await gate.pass()
                return "old"
            }
            return "new"
        }
        let slow = Task { await loader.load() }
        await gate.someoneIsWaiting()
        await loader.load()
        #expect(loader.value == "new")
        await gate.open()
        await slow.value
        #expect(loader.value == "new")
    }

    @Test func partsOfAListAreJoinedWithoutRepeats() async {
        let list = PagedLoader<Row> { before in
            before == nil ? Page(items: [Row(id: 3), Row(id: 2)], next: "2") : Page(items: [Row(id: 2), Row(id: 1)], next: nil)
        }
        #expect(list.items == nil)
        await list.load()
        #expect(list.hasMore)
        await list.loadMore()
        #expect(list.items?.map(\.id) == [3, 2, 1])
        #expect(!list.hasMore)
        await list.loadMore()
        list.replace(Row(id: 2, word: "changed"))
        #expect(list.items == [Row(id: 3), Row(id: 2, word: "changed"), Row(id: 1)])
    }

    @Test func theRecoveryCodeStaysUntilItIsSavedAlsoAfterARestart() async throws {
        let server = FakeServer(), vault = MemoryVault()
        await server.on("POST /v1/accounts") { _ in reply(201, session("t", code: "AAAAA-BBBBB")) }
        await server.on("GET /v1/me") { _ in HTTPResponse(status: 200, body: try fixture("me")) }
        let first = app(server, vault)
        #expect(await first.signUp(email: " mona@example.test ", password: "synthetic pass phrase", name: "Mona", country: .GB) == nil)
        guard case .recoveryCode("AAAAA-BBBBB") = first.phase else { Issue.record("no code shown"); return }
        let body = try jsonObject(await server.requests.first)
        #expect(body["device"] as? String == "phone" && body["country"] as? String == "GB" && body["email"] as? String == "mona@example.test")

        let second = app(server, vault)
        await second.start()
        guard case .recoveryCode("AAAAA-BBBBB") = second.phase else { Issue.record("code lost by a restart"); return }
        await second.recoveryCodeIsSaved()
        #expect(second.workspace?.me.name == "Mona Example")
        #expect(vault.load()?.unsavedRecoveryCode == nil)
        #expect(vault.load()?.token == "t")
    }

    @Test func aNewPasswordShowsItsRecoveryCodeUntilItIsSaved() async throws {
        let server = FakeServer(), vault = MemoryVault(stored(me: owner))
        await server.on("POST /v1/me/password") { _ in reply(201, #"{"recoveryCode":"CCCCC-DDDDD"}"#) }
        let model = app(server, vault)
        await model.start()
        #expect(await model.changePassword(current: "synthetic pass phrase", new: "a newer pass phrase") == nil)
        guard case .recoveryCode("CCCCC-DDDDD") = model.phase else { Issue.record("no code shown"); return }
        #expect(vault.load()?.unsavedRecoveryCode == "CCCCC-DDDDD")
        await model.recoveryCodeIsSaved()
        #expect(model.workspace?.me == owner)
        #expect(vault.load()?.unsavedRecoveryCode == nil)
    }

    @Test func theAppOpensWithNoConnection() async {
        let model = app(FakeServer(), MemoryVault(stored(me: owner)))
        await model.start()
        #expect(model.workspace?.me == owner)
        #expect(model.workspace?.canChange == true)
    }

    @Test func aFreshInstallIgnoresAnOldKeychainItem() async {
        let vault = MemoryVault(stored(me: owner)), settings = MemorySettings(hasRunBefore: false)
        let model = app(FakeServer(), vault, settings: settings)
        await model.start()
        guard case .signedOut = model.phase else { Issue.record("still signed in"); return }
        #expect(vault.load() == nil)
        #expect(settings.hasRunBefore)
    }

    @Test func aSessionEndedByTheServerLeadsToTheSignInScreen() async throws {
        let server = FakeServer(), outbox = MemoryOutboxStore()
        await server.on("GET /v1/overview") { _ in refusal(401, "SIGN_IN") }
        await outbox.add(Data([1]), fileName: "page.jpg", at: start)
        let model = app(server, MemoryVault(stored(me: owner)), outbox: outbox)
        await model.start()
        await model.workspace?.overview.load()
        guard case .signedOut = model.phase else { Issue.record("still signed in"); return }
        #expect(model.wasEnded)
        #expect(await outbox.items().count == 1)
    }

    @Test func signingOutKeepsUnsentPagesAndClosingTheAccountDeletesThem() async throws {
        let server = FakeServer(), outbox = MemoryOutboxStore(), vault = MemoryVault(stored(me: owner))
        await server.on("POST /v1/me/close") { request in
            try jsonObject(request)["password"] as? String == "right" ? reply(204) : refusal(401, "WRONG_SIGN_IN")
        }
        await outbox.add(Data([1]), fileName: "page.jpg", at: start)
        let model = app(server, vault, outbox: outbox)
        await model.start()
        await model.signOut()
        #expect(await outbox.items().count == 1)
        #expect(vault.load() == nil)

        vault.save(stored(me: owner))
        let again = app(server, vault, outbox: outbox)
        await again.start()
        #expect(await again.close(password: "wrong") == .refused(code: "WRONG_PASSWORD", retryAfter: nil))
        #expect(again.workspace != nil)
        #expect(await outbox.items().count == 1)
        #expect(await again.close(password: "right") == nil)
        #expect(await outbox.items().isEmpty)
        #expect(vault.load() == nil)
    }

    @Test func aKeptPhotoIsSentAndTheListsAreLoadedAgain() async throws {
        let server = FakeServer()
        await server.on("POST /v1/documents") { _ in reply(201, #"{"documentId":"d"}"#) }
        await server.on("GET /v1/documents") { _ in HTTPResponse(status: 200, body: try fixture("documents")) }
        let model = app(server, MemoryVault(stored(me: owner)))
        await model.start()
        let workspace = try #require(model.workspace)
        #expect(await workspace.capture.keep(Data([0xFF, 0xD8, 0xFF]), fileName: "page.jpg"))
        #expect(workspace.capture.items.count == 1)
        await workspace.capture.send(everything: true)
        #expect(workspace.capture.items.isEmpty)
        #expect(workspace.documents.items?.count == 3)
    }

    @Test func lockingALineShowsOnItsPageAndInTheLedger() async throws {
        let server = FakeServer(), document = "GET /v1/documents/c692e981"
        await server.on(document) { _ in HTTPResponse(status: 200, body: try fixture("document")) }
        await server.on("GET /v1/documents/c692e981/page") { _ in reply(200, "a,b", headers: ["content-type": "text/plain"]) }
        await server.on("POST /v1/preview") { _ in HTTPResponse(status: 200, body: try fixture("preview")) }
        await server.on("POST /v1/extractions/79d63fec-9a0a-4988-b3f3-8aca09fde741/lines/1/lock") { _ in HTTPResponse(status: 201, body: try fixture("locked")) }
        await server.on("GET /v1/entries") { _ in HTTPResponse(status: 200, body: try fixture("entries")) }
        let model = app(server, MemoryVault(stored(me: owner)))
        await model.start()
        let workspace = try #require(model.workspace), page = workspace.page("c692e981")
        await page.load()
        #expect(page.content == .text("a,b"))
        #expect(!page.canRead)
        let reading = try #require(page.detail.value?.reading)
        let editor = try #require(workspace.editor(line: 1, of: reading))
        #expect(editor.amount == "4.80" && editor.direction == .out)
        await editor.confirm()
        await editor.lock()
        #expect(await server.sent(document).count == 2)
        #expect(workspace.entries.items?.count == 3)
    }

    @Test func aViewerChecksAnEntryAndCannotChangeIt() async throws {
        let server = FakeServer(), viewer = Me(email: "v@example.test", name: "Omar Example", role: .viewer, country: .GB, region: "eu-central", homeCurrency: "GBP")
        await server.on("GET /v1/entries") { _ in HTTPResponse(status: 200, body: try fixture("entries")) }
        let model = app(server, MemoryVault(stored(me: viewer)))
        await model.start()
        let workspace = try #require(model.workspace)
        #expect(!workspace.canChange)
        await workspace.entries.load()
        let entry = try #require(workspace.entries.items?.first), route = "POST /v1/entries/\(entry.entryId)/checks"
        await server.on(route) { _ in reply(201, "{}") }
        #expect(await workspace.check(entry, state: .question, note: "  ") == nil)
        let body = try jsonObject(await server.sent(route).first)
        #expect(body["state"] as? String == "question")
        #expect(body["note"] is NSNull)
        #expect(workspace.entries.items?.first?.check == Entry.Check(state: .question, note: nil, by: "Omar Example", at: Instant.text(from: start)))
    }

    @Test func anInvitationThatDoesNotWorkHasItsOwnSentence() async {
        let server = FakeServer()
        await server.on("POST /v1/invitations/accept") { _ in refusal(401, "WRONG_CODE") }
        let model = app(server, MemoryVault())
        let problem = await model.accept(invitation: " AAAA ", email: "v@example.test", password: "synthetic pass phrase", name: "Omar")
        #expect(problem?.code == "WRONG_INVITATION")
        await server.on("POST /v1/invitations/accept") { _ in refusal(409, "EMAIL_TAKEN") }
        #expect(await model.accept(invitation: "AAAA", email: "v@example.test", password: "synthetic pass phrase", name: "Omar")?.code == "EMAIL_TAKEN")
    }

    @Test func theLanguageIsRemembered() {
        let settings = MemorySettings()
        let model = app(FakeServer(), MemoryVault(), settings: settings)
        #expect(model.language == .arabic)
        model.language = .english
        #expect(settings.language == .english)
    }

    @Test func theSubscriptionStubNeverCharges() async {
        #expect(await StubSubscriptionGate().currentPlan() == .free)
    }
}
