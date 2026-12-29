import Observation

/// One thing a screen loads. It keeps the last value while it loads again or fails, so a screen
/// goes blank only when there was never anything to show.
@MainActor
@Observable
public final class Loader<Value: Sendable> {
    public private(set) var value: Value?
    public private(set) var problem: Problem?
    public private(set) var isLoading = false

    @ObservationIgnored private let fetch: @Sendable () async throws -> Value
    @ObservationIgnored private var turn = 0

    public init(_ fetch: @escaping @Sendable () async throws -> Value) { self.fetch = fetch }

    public func load() async {
        turn += 1
        let mine = turn
        isLoading = true
        // A task of its own: SwiftUI cancels a refresh when the view it started from is drawn again.
        let result = await Task { [fetch] in await Self.outcome(of: fetch) }.value
        // A slow answer to an older question must not replace a newer one.
        guard mine == turn else { return }
        isLoading = false
        switch result {
        case .success(let fresh): (value, problem) = (fresh, nil)
        case .failure(let failure): problem = failure
        }
    }

    /// A newer value that came another way. An answer that is still on its way is older, and is dropped.
    public func show(_ fresh: Value) {
        turn += 1
        (value, problem, isLoading) = (fresh, nil, false)
    }

    nonisolated private static func outcome(of fetch: @Sendable () async throws -> Value) async -> Result<Value, Problem> {
        do { return .success(try await fetch()) } catch { return .failure(Problem(error)) }
    }
}

/// A long list, loaded a part at a time.
@MainActor
@Observable
public final class PagedLoader<Item: Identifiable & Sendable> where Item.ID: Sendable {
    /// Nothing before the first answer, which is not the same as an empty list.
    public private(set) var items: [Item]?
    public private(set) var problem: Problem?
    public private(set) var isLoading = false
    public var hasMore: Bool { next != nil }

    @ObservationIgnored private let fetch: @Sendable (_ before: String?) async throws -> Page<Item>
    @ObservationIgnored private var turn = 0
    private var next: String?

    public init(_ fetch: @escaping @Sendable (_ before: String?) async throws -> Page<Item>) { self.fetch = fetch }

    public func load() async { await load(before: nil) }

    public func loadMore() async {
        guard !isLoading, let next else { return }
        await load(before: next)
    }

    /// Puts a changed item in place of the old one without asking for the whole list again.
    public func replace(_ item: Item) {
        items = items?.map { $0.id == item.id ? item : $0 }
    }

    private func load(before: String?) async {
        turn += 1
        let mine = turn
        isLoading = true
        let result = await Task { [fetch] in await Self.outcome(of: fetch, before: before) }.value
        guard mine == turn else { return }
        isLoading = false
        switch result {
        case .success(let page):
            if before == nil {
                items = page.items
            } else {
                // Something added since the first part moves the rest down, so parts can overlap.
                let known = Set((items ?? []).map(\.id))
                items = (items ?? []) + page.items.filter { !known.contains($0.id) }
            }
            (next, problem) = (page.next, nil)
        case .failure(let failure):
            problem = failure
        }
    }

    nonisolated private static func outcome(of fetch: @Sendable (String?) async throws -> Page<Item>, before: String?) async -> Result<Page<Item>, Problem> {
        do { return .success(try await fetch(before)) } catch { return .failure(Problem(error)) }
    }
}
