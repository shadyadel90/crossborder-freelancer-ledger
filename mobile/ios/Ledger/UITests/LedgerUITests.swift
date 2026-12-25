import XCTest

/// Walks the app against the local API and its invented people, in English and in Arabic, and takes a picture of each screen.
///
/// Start the server with `npm run seed:demo` and `npm run api`, then run the scheme's tests on a simulator. The pictures go to
/// docs/design/screenshots/iphone.
@MainActor
final class LedgerUITests: XCTestCase {
    struct Person {
        let language: String, email: String, ledger: String, dates: String, home: String
        var isRightToLeft: Bool { language == "ar" }
    }
    static let robin = Person(language: "en", email: "robin@example.test", ledger: "Ledger", dates: "Dates", home: "Home")
    static let nour = Person(language: "ar", email: "nour@example.test", ledger: "الدفتر", dates: "المواعيد", home: "الرئيسية")
    static let password = "synthetic pass phrase"
    static let shots = URL(fileURLWithPath: #filePath).deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
        .appendingPathComponent("docs/design/screenshots/iphone")

    func testEnglishWalk() throws { try walk(Self.robin) }
    func testArabicWalk() throws { try walk(Self.nour) }

    /// Home, what the figure is made of, the statements, one line from the page into the ledger, the ledger, the dates.
    private func walk(_ p: Person) throws {
        continueAfterFailure = false
        let app = launch(p), n = p.language
        signOutIfNeeded(app)
        shot("\(n)-01-welcome")
        signIn(app, p)
        XCTAssertTrue(el(app, "setAside").waitForExistence(timeout: 40), "The figure on the first screen never came")
        settle()
        shot("\(n)-02-home")
        let before = el(app, "setAside").label

        tap(app, "made")
        XCTAssertTrue(app.navigationBars.buttons.firstMatch.waitForExistence(timeout: 10))
        settle()
        shot("\(n)-03-set-aside")
        // The way back stands on the side that the language of the app asks for, on a phone set to English.
        let back = app.navigationBars.buttons.element(boundBy: 0)
        if p.isRightToLeft { XCTAssertGreaterThan(back.frame.midX, app.frame.midX, "In Arabic the way back belongs on the right") } else { XCTAssertLessThan(back.frame.midX, app.frame.midX) }
        back.tap()

        tap(app, "documents")
        XCTAssertTrue(el(app, "page").waitForExistence(timeout: 30), "No statement in the list")
        settle()
        shot("\(n)-04-statements")
        app.navigationBars.buttons.element(boundBy: 0).tap()

        tap(app, "waiting")
        XCTAssertTrue(el(app, "line").waitForExistence(timeout: 30), "The page has no line to check")
        settle()
        shot("\(n)-05-page")
        tap(app, "line")
        let confirm = el(app, "confirm")
        XCTAssertTrue(confirm.waitForExistence(timeout: 10))
        settle()
        shot("\(n)-06-check-a-line")
        let rate = app.textFields.element(boundBy: 0)
        if rate.exists, app.textFields.count == 2 { type(rate, p.isRightToLeft ? "50" : "0.8"); type(app.textFields.element(boundBy: 1), "Bank\n") }
        confirm.tap()
        let lock = el(app, "lock")
        if !lock.waitForExistence(timeout: 20) { shot("failed-\(n)-confirm"); XCTFail("The line was not confirmed") }
        settle()
        shot("\(n)-07-what-it-adds")
        lock.tap()
        let done = el(app, "done")
        XCTAssertTrue(done.waitForExistence(timeout: 20), "The line was not locked")
        settle()
        shot("\(n)-08-locked")
        done.tap()

        app.navigationBars.buttons.element(boundBy: 0).tap()
        XCTAssertTrue(el(app, "setAside").waitForExistence(timeout: 20))
        XCTAssertFalse(before.isEmpty)
        app.tabBars.buttons[p.ledger].tap()
        XCTAssertTrue(el(app, "entry").waitForExistence(timeout: 30), "The ledger is empty")
        settle()
        shot("\(n)-09-ledger")
        el(app, "entry").tap()
        settle()
        shot("\(n)-10-entry")
        app.navigationBars.buttons.element(boundBy: 0).tap()
        app.tabBars.buttons[p.dates].tap()
        settle()
        shot("\(n)-11-dates")
        XCTAssertEqual(app.tabBars.buttons.count, 3)

        app.tabBars.buttons[p.home].tap()
        tap(app, "account")
        XCTAssertTrue(el(app, "signOut").waitForExistence(timeout: 10))
        settle()
        shot("\(n)-12-account")
    }

    /// The largest text must leave every figure and button within reach.
    func testLargestText() throws {
        continueAfterFailure = false
        for p in [Self.robin, Self.nour] {
            let app = launch(p, extra: ["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"])
            signOutIfNeeded(app)
            signIn(app, p)
            XCTAssertTrue(el(app, "setAside").waitForExistence(timeout: 40))
            settle()
            shot("\(p.language)-20-largest-home")
            reveal(app, el(app, "photograph"))
            shot("\(p.language)-21-largest-home-lower")
        }
    }

    /// No test can listen to VoiceOver. Xcode's audit checks what it reads: names, sizes of what can be tapped, contrast, and text that is cut off.
    func testAccessibilityAudit() throws {
        continueAfterFailure = true
        for p in [Self.robin, Self.nour] {
            let app = launch(p)
            signOutIfNeeded(app)
            audit(app, "\(p.language) welcome")
            signIn(app, p)
            XCTAssertTrue(el(app, "setAside").waitForExistence(timeout: 40))
            audit(app, "\(p.language) home")
            app.swipeUp()
            audit(app, "\(p.language) home, moved up")
            app.tabBars.buttons[p.ledger].tap()
            XCTAssertTrue(el(app, "entry").waitForExistence(timeout: 30))
            audit(app, "\(p.language) ledger")
            app.swipeUp()
            audit(app, "\(p.language) ledger, moved up")
            app.tabBars.buttons[p.dates].tap()
            audit(app, "\(p.language) dates")
            app.swipeUp()
            audit(app, "\(p.language) dates, moved up")
        }
    }

    /// Some simulated iPhones stay light when they are told to turn dark. Apple's own Settings shows whether this one does.
    /// If it does, the app has to follow it. If it does not, the app is asked for dark by itself, and only that is checked.
    func testDarkMode() throws {
        continueAfterFailure = true
        XCUIDevice.shared.appearance = .dark
        addTeardownBlock { @MainActor in XCUIDevice.shared.appearance = .light }
        let settings = XCUIApplication(bundleIdentifier: "com.apple.Preferences")
        settings.launch()
        settle()
        let isPhoneDark = isDark()
        settings.terminate()
        print("Dark check: the simulated iPhone \(isPhoneDark ? "turned dark" : "stayed light")")
        for p in [Self.robin, Self.nour] {
            let app = launch(p, extra: isPhoneDark ? [] : ["-look", "dark"])
            signOutIfNeeded(app)
            settle()
            XCTAssertTrue(isDark(), "The app is not dark")
            shot("\(p.language)-40-dark-welcome")
            signIn(app, p)
            XCTAssertTrue(el(app, "setAside").waitForExistence(timeout: 40))
            audit(app, "\(p.language) dark home")
            shot("\(p.language)-41-dark-home")
            tap(app, "waiting")
            XCTAssertTrue(el(app, "line").waitForExistence(timeout: 30), "The page has no line to check")
            tap(app, "line")
            XCTAssertTrue(el(app, "confirm").waitForExistence(timeout: 10))
            audit(app, "\(p.language) dark line")
            shot("\(p.language)-42-dark-check-a-line")
            app.navigationBars.buttons.element(boundBy: 0).tap()
            app.navigationBars.buttons.element(boundBy: 0).tap()
            app.tabBars.buttons[p.ledger].tap()
            XCTAssertTrue(el(app, "entry").waitForExistence(timeout: 30))
            audit(app, "\(p.language) dark ledger")
            shot("\(p.language)-43-dark-ledger")
            app.tabBars.buttons[p.dates].tap()
            settle()
            shot("\(p.language)-44-dark-dates")
        }
    }

    // MARK: Helpers

    private static var failures: [String: Int] = [:]
    /// The first two failures of a test leave a picture of the screen they happened on.
    nonisolated override func record(_ issue: XCTIssue) {
        let test = name.split(separator: " ").last.map { String($0.dropLast()) } ?? "test"
        if Thread.isMainThread { MainActor.assumeIsolated { LedgerUITests.keepFailure(test) } }
        super.record(issue)
    }
    private static func keepFailure(_ test: String) {
        let count = failures[test, default: 0] + 1
        failures[test] = count
        guard count <= 2 else { return }
        try? FileManager.default.createDirectory(at: shots, withIntermediateDirectories: true)
        try? XCUIScreen.main.screenshot().pngRepresentation.write(to: shots.appendingPathComponent("failed-\(test)-\(count).png"))
    }
    /// The mean brightness of the whole screen.
    private func isDark() -> Bool {
        guard let picture = XCUIScreen.main.screenshot().image.cgImage,
              let dot = CGContext(data: nil, width: 1, height: 1, bitsPerComponent: 8, bytesPerRow: 4, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { return false }
        dot.interpolationQuality = .high
        dot.draw(picture, in: CGRect(x: 0, y: 0, width: 1, height: 1))
        guard let bytes = dot.data?.assumingMemoryBound(to: UInt8.self) else { return false }
        return (Int(bytes[0]) + Int(bytes[1]) + Int(bytes[2])) / 3 < 110
    }
    private func launch(_ p: Person, extra: [String] = []) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = ["-language", p.language] + extra
        app.launch()
        return app
    }
    private func signOutIfNeeded(_ app: XCUIApplication) {
        if el(app, "signIn").waitForExistence(timeout: 8) { return }
        tap(app, "account")
        tap(app, "signOut")
        XCTAssertTrue(el(app, "signIn").waitForExistence(timeout: 20), "Signing out did not show the first screen")
    }
    private func signIn(_ app: XCUIApplication, _ p: Person) {
        tap(app, "signIn")
        type(app.textFields["email"], p.email)
        type(app.secureTextFields["password"], Self.password + "\n")
        tap(app, "go")
        closePasswordSheet(app)
    }
    /// iOS offers to save a password after each sign-in, in a sheet that belongs to the system and covers the app.
    private func closePasswordSheet(_ app: XCUIApplication) {
        let system = XCUIApplication(bundleIdentifier: "com.apple.springboard"), names = NSPredicate(format: "label IN %@", ["Not Now", "ليس الآن"])
        let until = Date(timeIntervalSinceNow: 20) // on a slow Mac it takes its time
        while Date() < until {
            for owner in [app, system] {
                let no = owner.buttons.matching(names).firstMatch
                if no.exists, no.isHittable { no.tap(); _ = no.waitForNonExistence(timeout: 5); return }
            }
            Thread.sleep(forTimeInterval: 0.5)
        }
    }
    private func el(_ app: XCUIApplication, _ id: String) -> XCUIElement { app.descendants(matching: .any).matching(identifier: id).firstMatch }
    private func tap(_ app: XCUIApplication, _ id: String) {
        let element = el(app, id)
        reveal(app, element)
        element.tap()
    }
    private func type(_ field: XCUIElement, _ text: String) {
        XCTAssertTrue(field.waitForExistence(timeout: 10), "There is no such field")
        field.tap()
        field.typeText(text)
    }
    /// Scrolls until the element can be tapped.
    private func reveal(_ app: XCUIApplication, _ element: XCUIElement) {
        if !element.waitForExistence(timeout: 20) { shot("failed-reveal") }
        XCTAssertTrue(element.exists, "\(element) is not on the screen")
        for _ in 0..<12 where !element.isHittable {
            app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.7)).press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.35)))
        }
    }
    private func settle() { Thread.sleep(forTimeInterval: 1.2) }
    private func shot(_ name: String) {
        try? FileManager.default.createDirectory(at: Self.shots, withIntermediateDirectories: true)
        try? XCUIScreen.main.screenshot().pngRepresentation.write(to: Self.shots.appendingPathComponent("\(name).png"))
    }
    private func audit(_ app: XCUIApplication, _ place: String) {
        settle()
        settle()
        // Text that is half under the clock, the bar or the buttons at the bottom cannot be measured. Such a screen is moved and audited again.
        let edges = [app.tabBars.firstMatch, el(app, "foot")].filter { $0.exists }.map { $0.frame.minY }, bottom = (edges.min() ?? app.frame.maxY) - 20
        // One kind at a time: all at once takes a slow Mac longer than the audit may take.
        for kind in [XCUIAccessibilityAuditType.contrast, .dynamicType, .textClipped, .all.subtracting([.contrast, .dynamicType, .textClipped])] {
            func run() throws {
                try app.performAccessibilityAudit(for: kind) { issue in
                    if issue.auditType == .contrast, let element = issue.element, element.frame.maxY > bottom || element.frame.minY < 64 || !element.isHittable { return true }
                    XCTFail("\(place): \(issue.compactDescription). \(issue.detailedDescription) (\(issue.element?.debugDescription.prefix(160) ?? "no element"))")
                    return true // recorded above, with the place it was found
                }
            }
            do { try run() } catch {
                settle()
                do { try run() } catch { XCTFail("\(place): the audit did not run: \(error)") }
            }
        }
    }
}
