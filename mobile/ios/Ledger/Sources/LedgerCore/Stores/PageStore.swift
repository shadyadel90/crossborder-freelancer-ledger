import Foundation
import Observation

/// One page: its picture, what was read from it, and how.
@MainActor
@Observable
public final class PageStore {
    public let id: String
    public let detail: Loader<DocumentDetail>
    public private(set) var number = 1
    public private(set) var contents: [Int: PageContent] = [:]
    public private(set) var contentProblem: Problem?
    public private(set) var isReading = false
    public private(set) var readingProblem: Problem?

    @ObservationIgnored private let api: LedgerAPI
    @ObservationIgnored private let changed: @MainActor () async -> Void

    init(id: String, api: LedgerAPI, changed: @escaping @MainActor () async -> Void) {
        (self.id, self.api, self.changed) = (id, api, changed)
        detail = Loader { try await api.document(id) }
    }

    public var content: PageContent? { contents[number] }

    public func load() async {
        await detail.load()
        guard detail.value?.deleted == false else { return }
        await show(number)
    }

    public func show(_ wanted: Int) async {
        guard wanted >= 1, wanted <= max(1, detail.value?.pages ?? 1) else { return }
        number = wanted
        contentProblem = nil
        guard contents[wanted] == nil else { return }
        do {
            contents[wanted] = try await api.page(wanted, of: id)
        } catch {
            if number == wanted { contentProblem = Problem(error) }
        }
    }

    /// Asks for a reading. It proposes lines and puts nothing in the ledger.
    public func read() async {
        guard !isReading else { return }
        isReading = true
        readingProblem = nil
        do { try await api.extract(id) } catch { readingProblem = Problem(error) }
        // Also after a failure: the reading may be there although its answer was lost.
        await detail.load()
        isReading = false
        await changed()
    }

    /// Once a line is locked the server does not read the page again.
    public var canRead: Bool {
        guard let page = detail.value, !page.deleted else { return false }
        return page.reading?.lines.contains { $0.entryId != nil } != true
    }
}
