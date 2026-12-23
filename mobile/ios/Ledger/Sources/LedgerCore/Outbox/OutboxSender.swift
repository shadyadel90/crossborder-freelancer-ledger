import Foundation

public enum OutboxEvent: Equatable, Sendable {
    case sending(String)
    case delivered(String, documentId: String?)
    case waiting(String)
    case refused(String, code: String)
}

/// Sends what is waiting, one page at a time.
///
/// A page leaves the phone only after the server said that it has it, now or from before. It never
/// becomes a ledger entry here. Reading, confirming and locking come later, with a person looking.
public actor OutboxSender {
    public typealias Upload = @Sendable (_ bytes: Data, _ fileName: String) async throws -> Delivery
    public typealias Watch = @Sendable (OutboxEvent) async -> Void

    private let store: any OutboxStore
    private let upload: Upload
    private let now: @Sendable () -> Date
    private var running: Task<Void, Never>?
    private var again = false

    public init(store: any OutboxStore, now: @escaping @Sendable () -> Date = { Date() }, upload: @escaping Upload) {
        (self.store, self.now, self.upload) = (store, now, upload)
    }

    /// - Parameter everything: also pages that are still waiting after a failure. For when the network
    ///   is back or the person asks.
    public func send(everything: Bool, watch: @escaping Watch = { _ in }) async {
        if let running {
            // The network can come back while a run is failing. That call must not be lost.
            again = again || everything
            return await running.value
        }
        let task = Task { await self.run(everything: everything, watch: watch) }
        running = task
        await task.value
    }

    private func run(everything: Bool, watch: @escaping Watch) async {
        await pass(everything: everything, watch: watch)
        while again {
            again = false
            await pass(everything: true, watch: watch)
        }
        running = nil
    }

    private func pass(everything: Bool, watch: Watch) async {
        let items = ((try? await store.items()) ?? []).filter { $0.refusal == nil && (everything || $0.nextAttemptAt <= now()) }
        for var item in items {
            // Unreadable means removed by the person meanwhile, or the phone was locked. Neither is a failure.
            guard let bytes = try? await store.bytes(for: item.key) else { continue }
            await watch(.sending(item.key))
            do {
                let delivery = try await upload(bytes, item.fileName)
                // If this fails the page is sent again later, and the server answers that it has it.
                try? await store.remove(item.key)
                await watch(.delivered(item.key, documentId: delivery.documentId))
            } catch {
                switch Self.verdict(on: error) {
                case .never(let code):
                    item.refusal = code
                    try? await store.update(item)
                    await watch(.refused(item.key, code: code))
                case .later(let wait):
                    item.attempts += 1
                    item.nextAttemptAt = now().addingTimeInterval(max(wait, Self.pause(after: item.attempts)))
                    try? await store.update(item)
                    await watch(.waiting(item.key))
                    // What stopped this page would stop the next one too.
                    return
                case .notNow:
                    await watch(.waiting(item.key))
                    return
                }
            }
        }
    }

    enum Verdict: Equatable {
        /// The file itself was refused. Sending it again would not help.
        case never(code: String)
        case later(wait: TimeInterval)
        /// Nobody is signed in who may send it.
        case notNow
    }

    static func verdict(on error: any Error) -> Verdict {
        guard case APIFailure.refused(let refusal) = error else {
            return error as? APIFailure == .signedOut ? .notNow : .later(wait: 0)
        }
        switch refusal.status {
        case 413: return .never(code: "TOO_LARGE")
        case 400, 415, 422: return .never(code: refusal.code)
        case 401, 403: return .notNow
        default: return .later(wait: TimeInterval(refusal.retryAfter ?? 0))
        }
    }

    /// Half a minute, then twice as long each time, up to an hour.
    static func pause(after attempts: Int) -> TimeInterval {
        min(3600, 30 * TimeInterval(1 << min(max(attempts, 1) - 1, 10)))
    }
}
