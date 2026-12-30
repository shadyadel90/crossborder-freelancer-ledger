import Foundation
import Testing
@testable import LedgerCore

struct BuildTests {
    @Test func aReleaseTalksOnlyOverHTTPS() {
        #expect(ServerAddress.url("http://127.0.0.1:8787", isDebug: false) == nil)
        #expect(ServerAddress.url("http://127.0.0.1:8787", isDebug: true) != nil)
        #expect(ServerAddress.url("https://example.org", isDebug: false)?.host == "example.org")
        for text in ["", "https://", "ftp://example.org"] { #expect(ServerAddress.url(text, isDebug: true) == nil, "\(text)") }
    }

    /// The screens have no tests of their own here, so this reads them.
    @Test func aCodeCannotBeSelectedAndTheScreensAreCovered() throws {
        let screens = URL(fileURLWithPath: #filePath).deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent().appendingPathComponent("Sources/LedgerUI")
        func source(_ name: String) throws -> String { try String(contentsOf: screens.appendingPathComponent(name), encoding: .utf8) }
        let parts = try source("Parts.swift"), root = try source("RootView.swift"), page = try source("PageView.swift")
        #expect(!parts.contains(".textSelection("))
        #expect(root.contains(".coveredWhenAway()"))
        #expect(page.contains(".coveredWhenAway()"))
    }
}
