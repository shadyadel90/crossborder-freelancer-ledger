#if canImport(SwiftUI) && canImport(UIKit)
import Accessibility
import LedgerCore
import SwiftUI
import UIKit
import UniformTypeIdentifiers

/// The disclaimer in the exact words it was given. Arabic adds a translation above it.
struct Notice: View {
    var showsSample = false
    @Environment(\.wording) private var t

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            if t.language == .arabic {
                Text(t(.notice))
            }
            Text(verbatim: Isolate.leftToRight(disclaimer))
                .environment(\.locale, Locale(identifier: "en"))
            if showsSample {
                Text(t(.appSample))
            }
        }
        .font(.note)
        .foregroundStyle(Palette.soft)
        .accessibilityElement(children: .combine)
    }
}

/// A label and a value side by side, or one above the other when the text is too large for that.
struct Pair<Label: View, Value: View>: View {
    @ViewBuilder let label: Label
    @ViewBuilder let value: Value

    var body: some View {
        Beside { label; value }
        .font(.row)
        .padding(.horizontal, 20)
        .padding(.vertical, 12)
        .frame(maxWidth: .infinity, minHeight: 56, alignment: .leading)
        .accessibilityElement(children: .combine)
    }
}

extension Pair where Label == Text, Value == Text {
    init(_ label: String, _ value: String, strong: Bool = false) {
        self.init {
            Text(label).font(.note).foregroundStyle(Palette.soft)
        } value: {
            Text(value).monospacedDigit().font(strong ? .rowStrong : .row)
        }
    }
}

/// Several pairs in one card.
struct Pairs: View {
    let rows: [(label: String, value: String)]

    var body: some View {
        Card {
            ForEach(Array(rows.enumerated()), id: \.offset) { index, row in
                if index > 0 { Rule() }
                Pair(row.label, row.value)
            }
        }
    }
}

/// The one large number of a screen. Its decimals are half as high and quiet, and so is the currency.
struct BigAmount: View {
    let amount: String
    let currency: String
    var isOut = false
    var isStruck = false
    @Environment(\.wording) private var t

    init(_ amount: String, _ currency: String, out isOut: Bool = false, struck isStruck: Bool = false) {
        (self.amount, self.currency, self.isOut, self.isStruck) = (amount, currency, isOut, isStruck)
    }
    init(_ money: Money, out isOut: Bool = false, struck isStruck: Bool = false) { self.init(money.amount, money.currency, out: isOut, struck: isStruck) }

    var body: some View {
        let parts = Wording.grouped(amount).split(separator: ".", maxSplits: 1).map(String.init)
        HStack(alignment: .firstTextBaseline, spacing: 8) {
            Text(verbatim: "\(isOut ? "\u{2212}" : "")\(parts.first ?? amount)").font(.figure)
                + Text(verbatim: parts.count > 1 ? ".\(parts[1])" : "").font(.custom(Letters.regular, size: 26, relativeTo: .largeTitle)).foregroundStyle(Palette.soft)
            Text(verbatim: currency).font(.note).foregroundStyle(Palette.soft).fixedSize()
        }
        .strikethrough(isStruck)
        .monospacedDigit()
        .lineLimit(1)
        .minimumScaleFactor(0.4)
        .environment(\.layoutDirection, .leftToRight)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(t.amount(amount, currency, out: isOut))
    }
}

/// The middle of a screen that says one thing: a small sign, a title and one line under it.
struct Middle: View {
    var symbol: String?
    var isProblem = false
    let title: String
    var text: String?

    var body: some View {
        VStack(spacing: 12) {
            if let symbol {
                Image(systemName: symbol).font(.system(size: 24, weight: .light)).foregroundStyle(isProblem ? Palette.warn : Palette.carbon)
                    .frame(width: 56, height: 56)
                    .background(isProblem ? Palette.warnFill : Palette.fill, in: .rect(cornerRadius: corner))
                    .accessibilityHidden(true)
                    .padding(.bottom, 8)
            }
            Title(title)
            if let text { Text(text).font(.note).foregroundStyle(Palette.soft) }
        }
        .multilineTextAlignment(.center)
        .frame(maxWidth: .infinity)
        .padding(.top, 40)
        .padding(.bottom, 16)
    }
}

/// What is needed less often waits behind a line that opens.
struct Fold<Content: View>: View {
    let title: String
    var note: String?
    @ViewBuilder let content: Content
    @State private var isOpen = false
    @Environment(\.accessibilityReduceMotion) private var isStill

    var body: some View {
        Card {
            Button { withAnimation(isStill ? nil : .easeInOut(duration: 0.24)) { isOpen.toggle() } } label: {
                HStack(spacing: 12) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(title).font(.row)
                        if let note { Text(note).font(.note).foregroundStyle(Palette.soft) }
                    }
                    .multilineTextAlignment(.leading)
                    .fixedSize(horizontal: false, vertical: true) // as many lines as large text needs
                    Spacer(minLength: 0)
                    Image(systemName: "chevron.down").font(.note).foregroundStyle(Palette.soft).rotationEffect(.degrees(isOpen ? 180 : 0)).accessibilityHidden(true)
                }
                .padding(.horizontal, 20)
                .padding(.vertical, 12)
                .frame(minHeight: 64)
                .contentShape(.rect)
            }
            .buttonStyle(.plain)
            .accessibilityAddTraits(isOpen ? .isSelected : [])
            if isOpen { content.padding(.bottom, 16) }
        }
    }
}

/// Two or three answers of equal width. With large text they go one under the other.
struct Choices<Value: Hashable>: View {
    let options: [(value: Value, text: String)]
    @Binding var chosen: Value?
    @Environment(\.dynamicTypeSize) private var size

    var body: some View {
        let layout = size.isAccessibilitySize ? AnyLayout(VStackLayout(spacing: 12)) : AnyLayout(HStackLayout(spacing: 12))
        layout {
            ForEach(Array(options.enumerated()), id: \.offset) { _, option in
                Button(option.text) { chosen = option.value }
                    .buttonStyle(ChoiceButton(isChosen: chosen == option.value))
                    .accessibilityAddTraits(chosen == option.value ? .isSelected : [])
            }
        }
    }
}

struct ProblemText: View {
    let text: String
    init(_ text: String) { self.text = text }

    var body: some View {
        Label {
            Text(text).frame(maxWidth: .infinity, alignment: .leading)
        } icon: {
            Image(systemName: "exclamationmark.triangle")
        }
        .font(.row)
        .foregroundStyle(Palette.warn)
        .padding(16)
        .background(Palette.warnFill, in: .rect(cornerRadius: corner))
        .accessibilityElement(children: .combine)
    }
}

/// Rows for something that is loaded. What was there before stays while it loads again or fails.
struct Loaded<Value: Sendable, Content: View>: View {
    let loader: Loader<Value>
    @ViewBuilder let content: (Value) -> Content

    var body: some View {
        if let value = loader.value {
            if let problem = loader.problem {
                StaleRow(problem: problem) { await loader.load() }
            }
            content(value)
        } else if let problem = loader.problem {
            ProblemRow(problem: problem) { await loader.load() }
        } else {
            LoadingRow()
        }
    }
}

struct LoadingRow: View {
    @Environment(\.wording) private var t

    var body: some View {
        HStack(spacing: 12) {
            ProgressView()
            Text(t(.commonLoading)).font(.note).foregroundStyle(Palette.soft)
        }
        .frame(maxWidth: .infinity, minHeight: 160)
        .accessibilityElement(children: .combine)
    }
}

/// Nothing could be shown.
struct ProblemRow: View {
    let problem: Problem
    let retry: @MainActor () async -> Void
    @Environment(\.wording) private var t

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            if problem.isOffline {
                Label(problem.text(t), systemImage: "wifi.slash")
            } else {
                ProblemText(problem.text(t))
            }
            Button(t(.commonRetry)) { Task { await retry() } }.buttonStyle(QuietButton())
        }
        .padding(.vertical, 8)
    }
}

/// Something is shown, and it may be old.
struct StaleRow: View {
    let problem: Problem
    let retry: @MainActor () async -> Void
    @Environment(\.wording) private var t

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Label {
                Text(verbatim: "\(problem.text(t)). \(t(.commonStale))")
            } icon: {
                Image(systemName: problem.isOffline ? "wifi.slash" : "exclamationmark.triangle")
            }
            .foregroundStyle(Palette.soft)
            Button(t(.commonRetry)) { Task { await retry() } }.buttonStyle(QuietButton())
        }
        .font(.note)
    }
}

/// A button that runs once at a time and shows that it is running.
struct TaskButton: View {
    let title: String
    let action: @MainActor () async -> Void
    @State private var isRunning = false

    init(_ title: String, action: @escaping @MainActor () async -> Void) {
        self.title = title
        self.action = action
    }

    var body: some View {
        Button {
            isRunning = true
            Task {
                await action()
                isRunning = false
            }
        } label: {
            HStack(spacing: 8) {
                if isRunning { ProgressView() }
                Text(title)
            }
        }
        .disabled(isRunning)
    }
}

/// A field: its name above it, and a white box.
struct RuledField<Control: View>: View {
    let label: String
    var note: String?
    @ViewBuilder let control: Control

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(label).font(.note).foregroundStyle(Palette.soft).accessibilityHidden(true)
            control.box()
            if let note { Text(note).font(.note).foregroundStyle(Palette.warn) }
        }
    }
}

extension View {
    /// iOS takes a picture of the screen for the app switcher when the app is left. This is what it gets to see.
    func coveredWhenAway() -> some View { modifier(CoveredWhenAway()) }
}

private struct CoveredWhenAway: ViewModifier {
    @Environment(\.scenePhase) private var scenePhase

    func body(content: Content) -> some View {
        content.overlay {
            if scenePhase != .active { Palette.ground.ignoresSafeArea() }
        }
    }
}

/// A code that is shown once, with a way to copy it that does not leave it lying around. It cannot be selected, because the
/// system's own Copy keeps it longer and on every device.
struct OneTimeCode: View {
    let code: String
    @Environment(\.wording) private var t
    @State private var isCopied = false

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(verbatim: Isolate.leftToRight(code))
                .font(.system(.title3, design: .monospaced))
                // Read letter by letter, because it is not a word.
                .speechSpellsOutCharacters()
                .frame(maxWidth: .infinity)
                .padding(20)
                .background(Palette.sheet, in: .rect(cornerRadius: corner))
            Button(t(.commonCopy)) {
                // Only on this device and not for long: any app that opens can read the clipboard.
                UIPasteboard.general.setItems(
                    [[UTType.utf8PlainText.identifier: code]],
                    options: [.localOnly: true, .expirationDate: Date().addingTimeInterval(600)])
                isCopied = true
                AccessibilityNotification.Announcement(t(.commonCopied)).post()
            }
            .buttonStyle(QuietButton())
            if isCopied { Text(t(.commonCopied)).font(.note).foregroundStyle(Palette.soft) }
        }
        .privacySensitive()
    }
}
#endif
