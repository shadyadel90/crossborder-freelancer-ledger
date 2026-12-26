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

    /// `LEDGER_SERVER` in project.yml. A build without it is a mistake, and this says so at once.
    private static var server: URL {
        guard let text = Bundle.main.object(forInfoDictionaryKey: "LedgerServer") as? String, let url = URL(string: text), url.host() != nil else {
            preconditionFailure("Set LEDGER_SERVER in App/project.yml")
        }
        return url
    }
}
