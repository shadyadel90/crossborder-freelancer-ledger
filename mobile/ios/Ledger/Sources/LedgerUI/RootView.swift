#if canImport(SwiftUI) && canImport(UIKit)
import LedgerCore
import Network
import SwiftUI
import UIKit

/// The whole app. The language is chosen inside it, so direction and wording are set here and not
/// taken from the phone.
public struct LedgerRoot: View {
    private let app: AppModel

    public init(app: AppModel) {
        self.app = app
        Letters.register
        paintBars()
        Self.follow(app.language)
    }

    /// The layout direction of SwiftUI does not reach the parts made by UIKit: text fields, the bars and the back gesture. They
    /// follow the phone unless told otherwise, so in Arabic on an English iPhone they would point the wrong way. Only views made
    /// after this call follow it, so the screens are made again when the language changes.
    private static func follow(_ language: Language) {
        UIView.appearance().semanticContentAttribute = language.isRightToLeft ? .forceRightToLeft : .forceLeftToRight
    }

    public var body: some View {
        // A stack and not a Group: a task on a Group starts again with every screen inside it.
        ZStack {
            switch app.phase {
            case .starting: StartingView()
            case .stuck(let reason): StuckView(reason: reason)
            case .signedOut: WelcomeView()
            case .recoveryCode(let code): RecoveryCodeView(code: code)
            case .signedIn(let workspace): TabsView(workspace: workspace).id(ObjectIdentifier(workspace))
            }
        }
        .coveredWhenAway()
        .id(app.language)
        .onChange(of: app.language, initial: true) { _, new in Self.follow(new) }
        .tint(Palette.carbon)
        .font(.text)
        .environment(app)
        .environment(\.wording, app.wording)
        .environment(\.locale, app.wording.locale)
        .environment(\.layoutDirection, app.language.isRightToLeft ? .rightToLeft : .leftToRight)
        .task { await app.start() }
    }
}

private struct StartingView: View {
    @Environment(\.wording) private var t

    var body: some View {
        ProgressView(t(.authStarting))
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(Palette.ground)
    }
}

private struct StuckView: View {
    let reason: Message
    @Environment(\.wording) private var t
    @Environment(AppModel.self) private var app

    var body: some View {
        Paper {
            Middle(symbol: "exclamationmark.triangle", isProblem: true, title: t(reason))
        } foot: {
            TaskButton(t(.commonRetry)) { await app.start() }.buttonStyle(MainButton())
        }
    }
}

enum AppTab: Hashable { case overview, ledger, dates }

enum Route: Hashable {
    case documents
    case account
    case page(String)
    case line(document: String, index: Int)
    case byHand
    case setAside
    case choice
    case help
    case entry(Entry)
    case correct(Entry)
}

private struct TabsView: View {
    let workspace: Workspace
    @State private var tab = AppTab.overview
    @Environment(\.wording) private var t
    @Environment(\.scenePhase) private var scenePhase

    var body: some View {
        TabView(selection: $tab) {
            Sheets { OverviewView() }
                .tabItem { Label(t(.navOverview), systemImage: "house") }.tag(AppTab.overview)
            Sheets { LedgerView() }
                .tabItem { Label(t(.navLedger), systemImage: "book") }.tag(AppTab.ledger)
            Sheets { DatesView() }
                .tabItem { Label(t(.navCalendar), systemImage: "calendar") }.tag(AppTab.dates)
        }
        .environment(workspace)
        // These screens are made again when the language changes, so this also puts the notices in the new one.
        .task { await workspace.reminders.wake() }
        .task {
            // A new monitor reports the present state first, so this also runs once at the start.
            for await path in NWPathMonitor() where path.status == .satisfied {
                await sendWaiting()
            }
        }
        .onChange(of: scenePhase) { _, phase in
            if phase == .active {
                Task { await sendWaiting() }
                Task { await workspace.reminders.wake() }
            }
        }
    }

    private func sendWaiting() async {
        guard workspace.canChange else { return }
        await workspace.capture.send(everything: true)
    }
}

/// One stack of screens. Every tab can open the same ones.
private struct Sheets<First: View>: View {
    @ViewBuilder let first: First

    var body: some View {
        NavigationStack {
            first.navigationDestination(for: Route.self) { route in
                Group {
                switch route {
                case .documents: DocumentsView()
                case .account: AccountView()
                case .page(let id): PageView(id: id)
                case .line(let document, let index): LineView(source: .page(document: document, index: index))
                case .byHand: LineView(source: .byHand)
                case .setAside: SetAsideView()
                case .choice: ChoiceView()
                case .help: HelpView()
                case .entry(let entry): EntryView(opened: entry)
                case .correct(let entry): LineView(source: .entry(entry))
                }
                }
                .toolbar(.hidden, for: .tabBar)
            }
        }
    }
}
#endif
