#if canImport(SwiftUI) && canImport(UIKit)
import LedgerCore
import SwiftUI

/// One entry on its way into the ledger: change the fields, confirm, see what it would do, lock.
struct LineView: View {
    enum Source: Hashable {
        case page(document: String, index: Int)
        case byHand
    }

    let source: Source
    @Environment(\.wording) private var t
    @Environment(Workspace.self) private var workspace
    /// Kept from the first time, so loading the page again does not undo what was typed.
    @State private var editor: LineEditor? = nil

    var body: some View {
        Paper {
            if let editor {
                switch editor.phase {
                case .editing: EditingPart(editor: editor)
                case .confirmed(let input, let preview): ConfirmedPart(editor: editor, input: input, preview: preview)
                case .locked(let entry): LockedPart(entry: entry)
                }
            } else {
                ProblemText(t(.errNotFound))
            }
        }
        .navigationTitle(title)
        .navigationBarTitleDisplayMode(.inline)
        .onAppear {
            guard editor == nil else { return }
            switch source {
            case .byHand:
                editor = workspace.editorByHand()
            case .page(let document, let index):
                if let reading = workspace.page(document).detail.value?.reading { editor = workspace.editor(line: index, of: reading) }
            }
        }
    }

    private var title: String {
        switch source {
        case .byHand: t(.docsByhand)
        case .page(_, let index): t(.lineTitle, ["n": String(index + 1)])
        }
    }
}

private struct EditingPart: View {
    @Bindable var editor: LineEditor
    @Environment(\.wording) private var t

    var body: some View {
        Text(t(editor.target == .byHand ? .lineByhandNote : .fieldsNote)).font(.footnote).foregroundStyle(Palette.soft)
        DayField(label: .fieldDate, missing: .blankDate, day: $editor.date).inked(editor.isCopied(.date))
        RuledField(label: t(.fieldDescription)) {
            TextField(t(.fieldDescription), text: $editor.description, prompt: Text(verbatim: ""), axis: .vertical)
        }
        .inked(editor.isCopied(.description))
        RuledField(label: t(.fieldDirection), note: editor.direction == nil ? t(.blankDirection) : nil) {
            Picker(t(.fieldDirection), selection: $editor.direction) {
                ForEach(Direction.allCases, id: \.self) { Text(t($0.name)).tag(Direction?.some($0)) }
            }
            .pickerStyle(.segmented)
        }
        .inked(editor.isCopied(.direction))
        NumberField(label: t(.fieldAmount), note: editor.amount.isEmpty && editor.target != .byHand ? t(.blankAmount) : nil, text: $editor.amount)
            .inked(editor.isCopied(.amount))
        RuledField(label: t(.fieldCurrency), note: editor.currency == nil && editor.target != .byHand ? t(.blankCurrency) : nil) {
            Picker(t(.fieldCurrency), selection: $editor.currency) {
                if editor.currency == nil { Text(t(.fieldChoose)).tag(String?.none) }
                ForEach(choices, id: \.self) { Text(verbatim: $0).tag(String?.some($0)) }
            }
            .labelsHidden()
        }
        .inked(editor.isCopied(.currency))
        if editor.needsRate { RatePart(editor: editor) }
        VStack(alignment: .leading, spacing: 12) {
            if let problem = editor.problem { ProblemText(problem.text(t)) }
            TaskButton(t(.actConfirm)) { await editor.confirm() }.buttonStyle(MainButton())
        }
        .padding(.vertical, 8)
    }

    /// A page can name a currency the server does not take. It is shown, and the server refuses it.
    private var choices: [String] {
        guard let current = editor.currency, !currencies.contains(current) else { return currencies }
        return [current] + currencies
    }
}

/// The rate, where it comes from and its day. All three are stored with the entry.
private struct RatePart: View {
    @Bindable var editor: LineEditor
    @Environment(\.wording) private var t

    var body: some View {
        PartTitle(t(.lineRateTitle))
        NumberField(
            label: t(.lineRateValue, ["home": Isolate.leftToRight(editor.homeCurrency), "currency": Isolate.leftToRight(editor.currency ?? "")]),
            text: $editor.rate)
        RuledField(label: t(.lineRateSource)) {
            TextField(t(.lineRateSource), text: $editor.rateSource, prompt: Text(verbatim: "")).autocorrectionDisabled()
        }
        DayField(label: .ledgerAsof, missing: .errBadRateDate, day: $editor.shownRateDay)
        if editor.needsReason { ReasonField(editor: editor) }
        Text(t(.homeKeeps)).font(.footnote).foregroundStyle(Palette.soft)
    }
}

private struct ReasonField: View {
    @Bindable var editor: LineEditor
    @Environment(\.wording) private var t

    var body: some View {
        RuledField(label: t(.lineRateReason)) {
            TextField(t(.lineRateReason), text: $editor.reason, prompt: Text(verbatim: ""), axis: .vertical)
        }
    }
}

/// Everything here is ink: a person confirmed it, and the figures came back from the server.
private struct ConfirmedPart: View {
    let editor: LineEditor
    let input: EntryInput
    let preview: EntryPreview
    @Environment(\.wording) private var t

    var body: some View {
        let isOut = input.direction == .out
        VStack(alignment: .leading, spacing: 4) {
            Label(t(.lineConfirmed), systemImage: "checkmark.circle").font(.footnote).foregroundStyle(Palette.soft)
            Text(verbatim: Isolate.natural(input.description)).font(.title3)
            Text(verbatim: "\(input.date.map(t.date) ?? "")\(t.comma)\(input.direction.map { t($0.name) } ?? "")").foregroundStyle(Palette.soft)
            Text(t.amount(preview.amount, out: isOut)).font(.title2.weight(.semibold).monospacedDigit())
        }
        .padding(.vertical, 8)
        .accessibilityElement(children: .combine)
        PartTitle(t(.homePreview))
        Pair(t(.lineHome), t.amount(preview.home, out: isOut), strong: true)
        if preview.amount.currency == preview.home.currency {
            Text(t(.lineSame)).foregroundStyle(Palette.soft)
        } else {
            Text(t(.lineRate, ["amount": t.amount(preview.amount), "rate": Isolate.leftToRight(preview.rate)])).monospacedDigit().foregroundStyle(Palette.soft)
        }
        Text(t(.lineEffect, ["amount": t.amount(preview.change)])).monospacedDigit()
        Pair(t(.lineSetaside), t.amount(preview.setAside))
        Text(verbatim: "\(t(.calYear, ["year": t.taxYear(preview.taxYear)])). \(t(.setRates))").font(.footnote).foregroundStyle(Palette.soft)
        Notice()
        if editor.needsReason { ReasonField(editor: editor) }
        VStack(alignment: .leading, spacing: 8) {
            if editor.mayBeLocked {
                ProblemText(t(.lineUnsure))
            } else if let problem = editor.problem {
                ProblemText(problem.text(t))
            }
            TaskButton(t(.actLock)) { await editor.lock() }.buttonStyle(MainButton())
            Button(t(.actEdit)) { editor.change() }.buttonStyle(QuietButton()).disabled(editor.isBusy)
        }
        .padding(.vertical, 8)
    }
}

private struct LockedPart: View {
    let entry: LockedEntry
    @Environment(\.wording) private var t
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Label(t(.actLocked), systemImage: "checkmark").font(.title3.weight(.semibold))
            Text(t.amount(entry.home)).font(.title2.weight(.semibold).monospacedDigit())
        }
        .padding(.vertical, 12)
        .accessibilityElement(children: .combine)
        Button(t(.commonDone)) { dismiss() }.buttonStyle(MainButton())
    }
}

// MARK: Fields

private extension Day? {
    /// What a date picker works with: a moment on this phone's calendar.
    var noonHere: Date {
        get { self?.noon(in: .current) ?? Date() }
        set { self = Day(newValue, in: .current) }
    }
}

private extension View {
    /// Blue while the value is still what the reader copied. A person's own value is ink. The colour
    /// is also said in words, for people who do not see it.
    func inked(_ isCopied: Bool) -> some View { modifier(Inked(isCopied: isCopied)) }
}

private struct Inked: ViewModifier {
    let isCopied: Bool
    @Environment(\.wording) private var t

    func body(content: Content) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            content
                .foregroundStyle(isCopied ? Palette.carbon : Palette.ink)
                .fontWeight(isCopied ? .regular : .semibold)
                .tint(isCopied ? Palette.carbon : Palette.ink)
            if isCopied { Text(t(.lineCopied)).font(.caption).foregroundStyle(Palette.soft) }
        }
        .listRowSeparator(.hidden)
    }
}

struct NumberField: View {
    let label: String
    var note: String? = nil
    @Binding var text: String

    var body: some View {
        RuledField(label: label, note: note) {
            TextField(label, text: $text, prompt: Text(verbatim: ""))
                // Not the decimal pad: in some regions it has a comma and no dot, and the server
                // takes a dot.
                .keyboardType(.numbersAndPunctuation)
                .autocorrectionDisabled()
                .monospacedDigit()
                .environment(\.layoutDirection, .leftToRight)
        }
    }
}

/// A date that may be missing. A picker always shows some date, so there is none until the person
/// asks for it. Otherwise today could pass for something the page said.
private struct DayField: View {
    let label: Message
    let missing: Message
    @Binding var day: Day?
    @Environment(\.wording) private var t

    var body: some View {
        RuledField(label: t(label), note: day == nil ? t(missing) : nil) {
            if day != nil {
                DatePicker(t(label), selection: $day.noonHere, displayedComponents: .date)
                    .labelsHidden()
                    .environment(\.calendar, Calendar(identifier: .gregorian))
            } else {
                Button(t(.fieldChoose)) { day = Day(Date(), in: .current) }.buttonStyle(QuietButton())
            }
        }
    }
}
#endif
