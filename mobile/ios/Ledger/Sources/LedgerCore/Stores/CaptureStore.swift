import Foundation
import Observation

/// Pages taken on this phone that the server does not have yet.
@MainActor
@Observable
public final class CaptureStore {
    public private(set) var items: [OutboxItem] = []
    public private(set) var sendingKey: String?
    /// The last page could not be written to the phone, so it is not safe.
    public private(set) var couldNotKeep = false

    @ObservationIgnored private let store: any OutboxStore
    @ObservationIgnored private let sender: OutboxSender
    @ObservationIgnored private let now: @Sendable () -> Date
    @ObservationIgnored private var delivered: @MainActor () async -> Void = {}
    @ObservationIgnored private var timer: Task<Void, Never>?
    @ObservationIgnored private var isStopped = false

    public init(store: any OutboxStore, now: @escaping @Sendable () -> Date = { Date() }, upload: @escaping OutboxSender.Upload) {
        (self.store, self.now) = (store, now)
        sender = OutboxSender(store: store, now: now, upload: upload)
    }

    /// Called after a run that put something on the server.
    public func whenDelivered(_ action: @escaping @MainActor () async -> Void) { delivered = action }

    /// Writes the page to the phone first, and only then tries to send it.
    @discardableResult
    public func keep(_ bytes: Data, fileName: String) async -> Bool {
        do {
            try await store.add(bytes, fileName: fileName, at: now())
            couldNotKeep = false
        } catch {
            couldNotKeep = true
            return false
        }
        await refresh()
        return true
    }

    public func refresh() async { items = (try? await store.items()) ?? items }

    /// - Parameter everything: also pages that wait for a later try.
    public func send(everything: Bool) async {
        guard !isStopped else { return }
        timer?.cancel()
        let count = Counter()
        await sender.send(everything: everything) { [weak self] event in
            if case .delivered = event { await count.add() }
            await self?.follow(event)
        }
        sendingKey = nil
        await refresh()
        planNextTry()
        if await count.value > 0 { await delivered() }
    }

    public func remove(_ key: String) async {
        try? await store.remove(key)
        await refresh()
    }

    /// For signing out. The pages stay on the phone.
    public func stop() {
        isStopped = true
        timer?.cancel()
    }

    public func removeAll() async {
        stop()
        try? await store.removeAll()
        await refresh()
    }

    private func follow(_ event: OutboxEvent) async {
        if case .sending(let key) = event { sendingKey = key } else { sendingKey = nil }
        await refresh()
    }

    private func planNextTry() {
        guard !isStopped, let next = items.filter({ $0.refusal == nil }).map(\.nextAttemptAt).min() else { return }
        let wait = max(1, next.timeIntervalSince(now()))
        timer = Task { [weak self] in
            try? await Task.sleep(for: .seconds(wait))
            guard !Task.isCancelled else { return }
            await self?.send(everything: false)
        }
    }

    private actor Counter {
        private(set) var value = 0
        func add() { value += 1 }
    }
}
