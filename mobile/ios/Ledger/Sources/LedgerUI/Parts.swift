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
                Text(t(.notice)).fontWeight(.semibold)
            }
            Text(verbatim: Isolate.leftToRight(disclaimer))
                .fontWeight(t.language == .arabic ? .regular : .semibold)
                .environment(\.locale, Locale(identifier: "en"))
            if showsSample {
                Text(t(.appSample)).foregroundStyle(Palette.soft)
            }
        }
        .font(.footnote)
        .accessibilityElement(children: .combine)
    }
}

/// A label and a value side by side, or one above the other when the text is too large for that.
struct Pair<Label: View, Value: View>: View {
    @ViewBuilder let label: Label
    @ViewBuilder let value: Value

    var body: some View {
        ViewThatFits(in: .horizontal) {
            HStack(alignment: .firstTextBaseline, spacing: 12) {
                label
                Spacer(minLength: 12)
                value
            }
            VStack(alignment: .leading, spacing: 2) {
                label
                value
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .accessibilityElement(children: .combine)
    }
}

extension Pair where Label == Text, Value == Text {
    init(_ label: String, _ value: String, strong: Bool = false) {
        self.init {
            Text(label).foregroundStyle(Palette.soft)
        } value: {
            Text(value).monospacedDigit().fontWeight(strong ? .semibold : .regular)
        }
    }
}

struct ProblemText: View {
    let text: String
    init(_ text: String) { self.text = text }

    var body: some View {
        Label {
            Text(text).foregroundStyle(Palette.ink)
        } icon: {
            Image(systemName: "exclamationmark.triangle").foregroundStyle(Palette.stop)
        }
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
            Text(t(.commonLoading)).foregroundStyle(Palette.soft)
        }
        .frame(minHeight: targetSize)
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
        .font(.footnote)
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

/// A field that looks like writing on a ruled line.
struct RuledField<Control: View>: View {
    let label: String
    var note: String?
    @ViewBuilder let control: Control

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(label).font(.subheadline).foregroundStyle(Palette.soft).accessibilityHidden(true)
            control.frame(maxWidth: .infinity, minHeight: targetSize, alignment: .leading)
            Rectangle().fill(note == nil ? Palette.edge : Palette.stop).frame(height: 1).accessibilityHidden(true)
            if let note { Text(note).font(.footnote).foregroundStyle(Palette.stop) }
        }
        .padding(.vertical, 4)
        // The field has a line of its own, and two lines would look like an empty row.
        .listRowSeparator(.hidden)
    }
}

/// A code that is shown once, with a way to copy it that does not leave it lying around.
struct OneTimeCode: View {
    let code: String
    @Environment(\.wording) private var t
    @State private var isCopied = false

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(verbatim: Isolate.leftToRight(code))
                .font(.title3.monospaced().weight(.semibold))
                // Read letter by letter, because it is not a word.
                .speechSpellsOutCharacters()
                .textSelection(.enabled)
            Button(t(.commonCopy)) {
                // Only on this device and not for long: any app that opens can read the clipboard.
                UIPasteboard.general.setItems(
                    [[UTType.utf8PlainText.identifier: code]],
                    options: [.localOnly: true, .expirationDate: Date().addingTimeInterval(600)])
                isCopied = true
                AccessibilityNotification.Announcement(t(.commonCopied)).post()
            }
            .buttonStyle(QuietButton())
            if isCopied { Text(t(.commonCopied)).font(.footnote).foregroundStyle(Palette.soft) }
        }
        .privacySensitive()
    }
}
#endif
