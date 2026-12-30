import LedgerCore
import LedgerUI
import SwiftUI

@main
struct LedgerApp: App {
    @State private var app = AppModel.live(server: LedgerApp.server)

    var body: some Scene {
        WindowGroup { LedgerRoot(app: app).preferredColorScheme(look) }
    }

    /// Light or dark follows the iPhone. A test can ask for dark, because a simulated iPhone does not always turn dark.
    private var look: ColorScheme? {
        #if DEBUG
        return UserDefaults.standard.string(forKey: "look") == "dark" ? .dark : nil
        #else
        return nil
        #endif
    }

    /// `LEDGER_SERVER` in project.yml. A build without it, or a release without https, is a mistake, and this says so at once.
    private static var server: URL {
        #if DEBUG
        let isDebug = true
        #else
        let isDebug = false
        #endif
        guard let text = Bundle.main.object(forInfoDictionaryKey: "LedgerServer") as? String, let url = ServerAddress.url(text, isDebug: isDebug) else {
            preconditionFailure("Set LEDGER_SERVER in App/project.yml. A release needs https")
        }
        return url
    }
}
