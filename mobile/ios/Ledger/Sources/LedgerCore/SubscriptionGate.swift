/// The line between the app and paid features. StoreKit would sit behind this protocol.
///
/// STUB. There is no product, no price, no StoreKit call and no billing anywhere in this project.
/// No screen uses it.
public protocol SubscriptionGate: Sendable {
    func currentPlan() async -> Plan
}

public enum Plan: String, Sendable, CaseIterable {
    case free
    case plus

    public var documentsPerMonth: Int? {
        switch self {
        case .free: 10
        case .plus: nil
        }
    }
}

/// Always answers with the plan it was given. It cannot charge anyone.
public struct StubSubscriptionGate: SubscriptionGate {
    private let plan: Plan
    public init(plan: Plan = .free) { self.plan = plan }
    public func currentPlan() async -> Plan { plan }
}
