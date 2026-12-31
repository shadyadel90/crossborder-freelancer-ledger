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
        XCTAssertTrue(el(app, "setAside").waitForExistence(timeout: 300), "The figure on the first screen never came")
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
        XCTAssertTrue(el(app, "line").waitForExistence(timeout: 120), "The page has no line to check")
        settle()
        shot("\(n)-05-page")
        tap(app, "line")
        let confirm = el(app, "confirm")
        XCTAssertTrue(confirm.waitForExistence(timeout: 10))
        settle()
        shot("\(n)-06-check-a-line")
        let lock = el(app, "lock")
        // On a slow Mac letters and presses are lost, and then the app asks again without a word to the server. So what was typed is read back, and the button is pressed again when nothing came, twice at most.
        for turn in 1...3 {
            if app.textFields.count == 2 {
                for (field, words) in [(app.textFields.element(boundBy: 0), p.isRightToLeft ? "50" : "0.8"), (app.textFields.element(boundBy: 1), "Bank")] where field.value as? String != words {
                    if turn == 1 { type(app, field, words) } else { rewrite(field, words) }
                }
                let last = app.textFields.element(boundBy: 1)
                if hasFocus(last) { last.typeText("\n") } // puts the keyboard away
            }
            if confirm.exists { confirm.tap() }
            if lock.waitForExistence(timeout: turn == 1 ? 60 : 30) { break }
            print("Noted: nothing came after press \(turn) on confirm. The fields hold \(app.textFields.allElementsBoundByIndex.map { $0.value as? String ?? "nothing" })")
        }
        if !lock.exists { shot("failed-\(n)-confirm"); XCTFail("The line was not confirmed") }
        settle()
        shot("\(n)-07-what-it-adds")
        lock.tap()
        let done = el(app, "done")
        // A line that looks like an entry of an earlier test is asked about first. Here it is another payment.
        if !done.waitForExistence(timeout: 20), el(app, "another").exists { tap(app, "another") }
        XCTAssertTrue(done.waitForExistence(timeout: 20), "The line was not locked")
        settle()
        shot("\(n)-08-locked")
        done.tap()

        app.navigationBars.buttons.element(boundBy: 0).tap()
        XCTAssertTrue(el(app, "setAside").waitForExistence(timeout: 20))
        XCTAssertFalse(before.isEmpty)
        place(app, p.ledger)
        XCTAssertTrue(el(app, "entry").waitForExistence(timeout: 30), "The ledger is empty")
        settle()
        shot("\(n)-09-ledger")
        el(app, "entry").tap()
        settle()
        shot("\(n)-10-entry")
        if !p.isRightToLeft { remove(app) }
        app.navigationBars.buttons.element(boundBy: 0).tap()
        place(app, p.dates)
        settle()
        shot("\(n)-11-dates")
        XCTAssertEqual(app.tabBars.buttons.count, 3)

        place(app, p.home)
        tap(app, "account")
        XCTAssertTrue(el(app, "signOut").waitForExistence(timeout: 10))
        settle()
        shot("\(n)-12-account")
    }

    /// The entry that is open is removed with a reason, and stays on the screen with it. Once is enough, so only the English walk does it.
    private func remove(_ app: XCUIApplication) {
        guard el(app, "remove").waitForExistence(timeout: 10) else { return print("Noted: the first entry no longer counts, so it cannot be removed") }
        let field = el(app, "reason"), removed = el(app, "removed")
        // On a slow Mac a press is lost now and then, so each one is repeated when nothing came of it.
        for _ in 0..<3 where !field.exists { tap(app, "remove"); _ = field.waitForExistence(timeout: 10) }
        reveal(app, field)
        type(app, field, "Typed in a test")
        if hasFocus(field) { field.typeText("\n") } // puts the keyboard away
        for _ in 0..<3 where !removed.exists {
            if el(app, "go").exists { tap(app, "go") }
            _ = removed.waitForExistence(timeout: 30)
        }
        XCTAssertTrue(removed.exists, "The entry was not removed")
        settle()
        shot("en-13-removed")
    }

    /// The largest text must leave every figure and button within reach.
    func testLargestText() throws {
        continueAfterFailure = false
        for p in [Self.robin, Self.nour] {
            let app = launch(p, extra: ["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"])
            signOutIfNeeded(app)
            signIn(app, p)
            XCTAssertTrue(el(app, "setAside").waitForExistence(timeout: 300))
            settle()
            shot("\(p.language)-20-largest-home")
            // The small line in the card that opens goes on in as many lines as it needs.
            let card = app.buttons.matching(NSPredicate(format: "label == %@", p.isRightToLeft ? "الدخل حسب العملة" : "Income by currency")).firstMatch
            reveal(app, card)
            card.tap()
            let note = app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", p.isRightToLeft ? "من القيود المقفلة" : "from locked entries only")).firstMatch
            reveal(app, note)
            XCTAssertGreaterThan(note.frame.height, 90, "This line has no room to go on")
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
            guard el(app, "setAside").waitForExistence(timeout: 300) else { return XCTFail("The figure on the first screen never came") } // nothing after it would say anything
            audit(app, "\(p.language) home")
            app.swipeUp()
            audit(app, "\(p.language) home, moved up")
            place(app, p.ledger)
            XCTAssertTrue(el(app, "entry").waitForExistence(timeout: 30))
            audit(app, "\(p.language) ledger")
            app.swipeUp()
            audit(app, "\(p.language) ledger, moved up")
            place(app, p.dates)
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
            guard el(app, "setAside").waitForExistence(timeout: 300) else { return XCTFail("The figure on the first screen never came") } // nothing after it would say anything
            audit(app, "\(p.language) dark home")
            shot("\(p.language)-41-dark-home")
            tap(app, "waiting")
            XCTAssertTrue(el(app, "line").waitForExistence(timeout: 120), "The page has no line to check")
            tap(app, "line")
            XCTAssertTrue(el(app, "confirm").waitForExistence(timeout: 10))
            audit(app, "\(p.language) dark line")
            shot("\(p.language)-42-dark-check-a-line")
            app.navigationBars.buttons.element(boundBy: 0).tap()
            app.navigationBars.buttons.element(boundBy: 0).tap()
            place(app, p.ledger)
            XCTAssertTrue(el(app, "entry").waitForExistence(timeout: 30))
            audit(app, "\(p.language) dark ledger")
            shot("\(p.language)-43-dark-ledger")
            place(app, p.dates)
            settle()
            shot("\(p.language)-44-dark-dates")
        }
    }

    // MARK: Helpers

    private static var failures: [String: Int] = [:]
    private static var hasSignedIn = false
    /// The first two failures of a test leave a picture of the screen they happened on.
    nonisolated override func record(_ issue: XCTIssue) {
        let test = name.split(separator: " ").last.map { String($0.dropLast()) } ?? "test"
        if Thread.isMainThread { MainActor.assumeIsolated { LedgerUITests.keepFailure(test) } }
        print("Noted: \(issue.compactDescription)")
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
        app.launchArguments = ["-language", p.language, "-noPasswordSheet", "YES"] + extra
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
        type(app, app.textFields["email"], p.email)
        let go = el(app, "go")
        // A slow Mac loses taps. A form that is still there is sent again, twice at most.
        for turn in 1...3 {
            // The server can also have said no, because a letter was lost on the way. A test sees the password as plain text, so both fields are read again and a wrong one is written anew.
            if turn > 1 { rewrite(el(app, "email"), p.email); rewrite(el(app, "password"), Self.password) }
            // First the words, which are read back because a slow Mac loses letters, and then the return key that puts the keyboard away, if it is still there.
            if el(app, "password").value as? String != Self.password { type(app, el(app, "password"), Self.password) }
            if hasFocus(el(app, "password")) { el(app, "password").typeText("\n") }
            tap(app, "go")
            // The first tab bar that a new simulated iPhone draws takes it up to a minute, and a question asked meanwhile ends the test. The next ones take a second.
            if !Self.hasSignedIn { Self.hasSignedIn = true; Thread.sleep(forTimeInterval: 90) }
            closePasswordSheet(app)
            if go.waitForNonExistence(timeout: 60) { return }
            print("Noted: the form was still there after try \(turn). The button is \(go.isEnabled ? "on" : "off"), and the texts are \(app.staticTexts.allElementsBoundByIndex.prefix(12).map { $0.label })")
        }
        shot("failed-\(p.language)-sign-in")
    }
    private func rewrite(_ field: XCUIElement, _ text: String) {
        for _ in 0..<3 where field.value as? String != text {
            // Beyond the last letter, so that the cursor stands at the end and the deletes take all of it.
            field.coordinate(withNormalizedOffset: CGVector(dx: 0.98, dy: 0.5)).tap()
            Thread.sleep(forTimeInterval: 1)
            guard hasFocus(field) else { continue }
            field.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: 40))
            field.typeText(text)
        }
    }
    /// iOS offers to save a password after each sign-in, in a sheet that belongs to the system and covers the app. On a slow Mac it can
    /// come half a minute late, so whoever finds something covered looks for it again.
    private func closePasswordSheet(_ app: XCUIApplication) {
        let until = Date(timeIntervalSinceNow: 3)
        while Date() < until { if closedPasswordSheet(app) { return }; Thread.sleep(forTimeInterval: 0.5) }
    }
    private func closedPasswordSheet(_ app: XCUIApplication) -> Bool {
        let names = NSPredicate(format: "label IN %@", ["Not Now", "ليس الآن"])
        for owner in [XCUIApplication(bundleIdentifier: "com.apple.springboard"), app] {
            let no = owner.buttons.matching(names).firstMatch
            if no.exists, no.isHittable { no.tap(); _ = no.waitForNonExistence(timeout: 5); return true }
        }
        return false
    }
    /// On a slow Mac the system's password sheet comes late and takes the first taps.
    private func place(_ app: XCUIApplication, _ name: String) {
        let button = app.tabBars.buttons[name]
        for _ in 0..<5 {
            _ = closedPasswordSheet(app)
            button.tap()
            Thread.sleep(forTimeInterval: 1)
            if button.isSelected { return }
        }
    }
    private func el(_ app: XCUIApplication, _ id: String) -> XCUIElement { app.descendants(matching: .any).matching(identifier: id).firstMatch }
    private func tap(_ app: XCUIApplication, _ id: String) {
        let element = el(app, id)
        reveal(app, element)
        element.tap()
    }
    private func type(_ app: XCUIApplication, _ field: XCUIElement, _ text: String) {
        XCTAssertTrue(field.waitForExistence(timeout: 10), "There is no such field")
        if !field.isHittable { _ = closedPasswordSheet(app) }
        field.tap()
        // On a slow Mac a tap during the slide of a new screen is lost.
        for _ in 0..<4 where !hasFocus(field) { Thread.sleep(forTimeInterval: 0.5) }
        for _ in 0..<3 where !hasFocus(field) {
            if !field.isHittable { _ = closedPasswordSheet(app) }
            field.tap()
            Thread.sleep(forTimeInterval: 1)
        }
        // A keyboard that is still sliding in loses letters.
        _ = app.keyboards.firstMatch.waitForExistence(timeout: 5)
        Thread.sleep(forTimeInterval: 1)
        field.typeText(text)
        guard field.elementType != .secureTextField, !text.hasSuffix("\n") else { return }
        for _ in 0..<3 {
            guard let got = field.value as? String, got.count < text.count else { return }
            field.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: got.count))
            field.typeText(text)
        }
    }
    private func hasFocus(_ field: XCUIElement) -> Bool { (field.value(forKey: "hasKeyboardFocus") as? Bool) == true }
    /// Scrolls until the element can be tapped.
    private func reveal(_ app: XCUIApplication, _ element: XCUIElement) {
        if !element.waitForExistence(timeout: 20) { shot("failed-reveal") }
        XCTAssertTrue(element.exists, "\(element) is not on the screen")
        for _ in 0..<40 where !element.isHittable {
            if closedPasswordSheet(app) { continue }
            app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.7)).press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.35)))
        }
    }
    private func settle() { Thread.sleep(forTimeInterval: 1.2) }
    private func shot(_ name: String) {
        try? FileManager.default.createDirectory(at: Self.shots, withIntermediateDirectories: true)
        try? XCUIScreen.main.screenshot().pngRepresentation.write(to: Self.shots.appendingPathComponent("\(name).png"))
    }
    private func audit(_ app: XCUIApplication, _ place: String) {
        _ = closedPasswordSheet(app)
        settle()
        settle()
        // Text that is half under the clock, the bar or the buttons at the bottom cannot be measured. Such a screen is moved and audited again.
        let edges = [app.tabBars.firstMatch, el(app, "foot")].filter { $0.exists }.map { $0.frame.minY }, bottom = (edges.min() ?? app.frame.maxY) - 20
        // One kind at a time: all at once takes a slow Mac longer than the audit may take.
        for kind in [XCUIAccessibilityAuditType.contrast, .dynamicType, .textClipped, .all.subtracting([.contrast, .dynamicType, .textClipped])] {
            var cut: [String: String] = [:], still: [String: String] = [:]
            func run() throws {
                try app.performAccessibilityAudit(for: kind) { issue in
                    if issue.auditType == .contrast, let element = issue.element, element.frame.maxY > bottom || element.frame.minY < 64 || !element.isHittable { return true }
                    let text = "\(place): \(issue.compactDescription). \(issue.detailedDescription) (\(issue.element?.debugDescription.prefix(160) ?? "no element"))"
                    if issue.auditType == .textClipped, let label = issue.element?.label, !label.isEmpty { cut[label] = text } else if issue.auditType == .dynamicType { still[issue.element?.label ?? text] = text } else { XCTFail(text) }
                    return true // recorded here, with the place it was found
                }
            }
            do { try run() } catch {
                settle()
                do { try run() } catch { XCTFail("\(place): the audit did not run: \(error)") }
            }
            // On a slow Mac a text is sometimes measured before it has grown, another one each time. One that never grows is found twice.
            if !still.isEmpty {
                let first = still
                still = [:]
                settle()
                do { try run() } catch { XCTFail("\(place): the audit did not run again: \(error)") }
                for (label, text) in first { if still[label] != nil { XCTFail(text) } else { print("Noted: \(place): \(label) did not grow in 1 of 2 looks") } }
            }
            // The audit makes the text grow, and then a text can end up half under the buttons, where it looks cut. So a text that looks cut is
            // looked at again in two other places on the screen. One that has too little room looks cut wherever it is, and fails.
            guard !cut.isEmpty else { continue }
            var times = cut.mapValues { _ in 1 }, found = cut
            for way in [(0.45, 0.57), (0.6, 0.36)] {
                app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: way.0)).press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: way.1)))
                settle()
                cut = [:]
                do { try run() } catch { XCTFail("\(place): the audit did not run again: \(error)") }
                for (label, text) in cut { times[label, default: 0] += 1; found[label] = text }
            }
            for (label, n) in times {
                print("Noted: \(place): \(label) looked cut in \(n) of 3 places")
                if n > 1 { XCTFail(found[label] ?? label) }
            }
        }
    }
}
