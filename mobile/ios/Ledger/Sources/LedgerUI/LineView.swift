#if canImport(SwiftUI) && canImport(UIKit)
import LedgerCore
import SwiftUI

/// One entry on its way into the ledger: change the fields, confirm, see what it would do, lock.
struct LineView: View {
    enum Source: Hashable {
        case page(document: String, index: Int)
        case byHand
        case entry(Entry)
    }

    let source: Source
    @Environment(\.wording) private var t
    @Environment(Workspace.self) private var workspace
    /// Kept from the first time, so loading the page again does not undo what was typed.
    @State private var editor: LineEditor? = nil

    var body: some View {
        Group {
            if let editor {
                switch editor.phase {
                case .editing: EditingPart(editor: editor)
                case .confirmed(let input, let preview):
                    if editor.alike.isEmpty { ConfirmedPart(editor: editor, input: input, preview: preview) } else { SamePart(editor: editor, input: input, preview: preview) }
                case .locked(let entry): LockedPart(title: .actLocked, home: entry.home)
                case .same: LockedPart(title: editor.isCorrection ? .ledgerRemoved : .lineRepeat, note: editor.isCorrection ? .sameReason : nil)
                }
            } else {
                Paper { ProblemText(t(.errNotFound)) }
            }
        }
        .plainBar(title)
        .onAppear {
            guard editor == nil else { return }
            switch source {
            case .byHand:
                editor = workspace.editorByHand()
            case .entry(let entry):
                editor = workspace.editor(correcting: workspace.latest(entry))
            case .page(let document, let index):
                if let reading = workspace.page(document).detail.value?.reading { editor = workspace.editor(line: index, of: reading) }
            }
        }
    }

    private var title: String {
        switch source {
        case .byHand: t(.docsByhand)
        case .entry: t(.ledgerCorrect)
        case .page(_, let index): t(.lineTitle, ["n": String(index + 1)])
        }
    }
}

private struct EditingPart: View {
    @Bindable var editor: LineEditor
    @Environment(\.wording) private var t

    /// Without a tap on "Edit", a line that the reader copied whole is one question: is this right?
    @State private var isChanging = false

    var body: some View {
        let isWhole = editor.isLine && editor.date != nil && editor.direction != nil && !editor.amount.isEmpty && editor.currency != nil
        Paper {
            if isWhole && !isChanging {
                VStack(spacing: 4) {
                    Text(t(.lineAsk)).font(.row).foregroundStyle(Palette.soft)
                    BigAmount(editor.amount, editor.currency ?? "", out: editor.direction == .out).foregroundStyle(Palette.carbon)
                    Text(t(.lineCopied)).font(.note).foregroundStyle(Palette.soft)
                }
                .multilineTextAlignment(.center)
                .frame(maxWidth: .infinity)
                .padding(.vertical, 32)
                Pairs(rows: [
                    (t(.fieldDescription), Isolate.natural(editor.description)), (t(.fieldDate), editor.date.map { t.date($0.text) } ?? ""),
                    (t(.fieldDirection), editor.direction.map { t($0.name) } ?? ""),
                ])
                if editor.needsRate { RatePart(editor: editor) }
            } else {
                Title(t(editor.isCorrection ? .ledgerCorrect : editor.isLine ? .lineAsk : .docsByhand))
                Text(t(editor.isCorrection ? .ledgerSub : editor.isLine ? .fieldsNote : .lineByhandNote)).font(.note).foregroundStyle(Palette.soft)
                fields
            }
        } foot: {
            if let problem = editor.problem { ProblemText(problem.text(t)) }
            TaskButton(t(isWhole && !isChanging ? .actRight : .actConfirm)) { await editor.confirm() }.buttonStyle(MainButton()).accessibilityIdentifier("confirm")
            if isWhole && !isChanging { Button(t(.actEdit)) { isChanging = true }.buttonStyle(QuietButton()) }
        }
    }

    @ViewBuilder private var fields: some View {
        DayField(label: .fieldDate, missing: .blankDate, day: $editor.date).inked(editor.isCopied(.date))
        RuledField(label: t(.fieldDescription)) {
            TextField(t(.fieldDescription), text: $editor.description, prompt: Text(verbatim: ""), axis: .vertical).accessibilityLabel(t(.fieldDescription))
        }
        .inked(editor.isCopied(.description))
        RuledField(label: t(.fieldDirection), note: editor.direction == nil ? t(.blankDirection) : nil) {
            Picker(t(.fieldDirection), selection: $editor.direction) {
                if editor.direction == nil { Text(t(.fieldChoose)).tag(Direction?.none) }
                ForEach(Direction.allCases, id: \.self) { Text(t($0.name)).tag(Direction?.some($0)) }
            }
            .labelsHidden()
        }
        .inked(editor.isCopied(.direction))
        NumberField(label: t(.fieldAmount), note: editor.amount.isEmpty && editor.isLine ? t(.blankAmount) : nil, text: $editor.amount)
            .inked(editor.isCopied(.amount))
        RuledField(label: t(.fieldCurrency), note: editor.currency == nil && editor.isLine ? t(.blankCurrency) : nil) {
            Picker(t(.fieldCurrency), selection: $editor.currency) {
                if editor.currency == nil { Text(t(.fieldChoose)).tag(String?.none) }
                ForEach(choices, id: \.self) { Text(verbatim: $0).tag(String?.some($0)) }
            }
            .labelsHidden()
        }
        .inked(editor.isCopied(.currency))
        if editor.needsRate { RatePart(editor: editor) }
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
        PartTitle(t(.lineRateTitle)).task(id: editor.rateQuestion) { await editor.findRate() }
        if let offer = editor.offer { OfferPart(editor: editor, offer: offer) }
        NumberField(
            label: t(.lineRateValue, ["quote": Isolate.leftToRight(editor.homeCurrency), "base": Isolate.leftToRight(editor.currency ?? "")]),
            text: $editor.rate)
        RuledField(label: t(.lineRateSource)) {
            TextField(t(.lineRateSource), text: $editor.rateSource, prompt: Text(verbatim: "")).accessibilityLabel(t(.lineRateSource)).autocorrectionDisabled()
        }
        DayField(label: .ledgerAsof, missing: .errBadRateDate, day: $editor.shownRateDay)
        if editor.needsReason { ReasonField(editor: editor) }
        Text(t(.homeKeeps)).font(.note).foregroundStyle(Palette.soft)
    }
}

/// The published rate above the fields. The button goes once they hold it.
private struct OfferPart: View {
    let editor: LineEditor
    let offer: RateOffer
    @Environment(\.wording) private var t

    var body: some View {
        Card {
            VStack(alignment: .leading, spacing: 4) {
                Text(t(.offerTitle)).font(.rowStrong)
                Text(verbatim: Isolate.leftToRight("1 \(editor.currency ?? "") = \(offer.rate) \(editor.homeCurrency)")).font(.row).monospacedDigit()
                Group {
                    Text(t(.offerFrom, ["source": t(offer.source.name), "date": t.date(offer.day)]))
                    if offer.quarterly { Text(t(.offerQuarterly)) }
                    if let through = offer.through { Text(t(.offerThrough, ["currency": Isolate.leftToRight(through)])) }
                }
                .font(.note)
                .foregroundStyle(Palette.soft)
            }
            .fixedSize(horizontal: false, vertical: true)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 20)
            .padding(.vertical, 12)
            .accessibilityElement(children: .combine)
            if !editor.holdsOffer {
                Rule()
                Button(t(.offerUse)) { editor.takeOffer() }.buttonStyle(QuietButton()).padding(.horizontal, 20).accessibilityIdentifier("offer")
            }
        }
    }
}

private struct ReasonField: View {
    @Bindable var editor: LineEditor
    @Environment(\.wording) private var t

    var body: some View {
        RuledField(label: t(.lineRateReason)) {
            TextField(t(.lineRateReason), text: $editor.reason, prompt: Text(verbatim: ""), axis: .vertical).accessibilityLabel(t(.lineRateReason))
        }
    }
}

/// Everything here is ink: a person confirmed it, and the figures came back from the server.
private struct ConfirmedPart: View {
    let editor: LineEditor
    let input: EntryInput
    let preview: EntryPreview
    @Environment(\.wording) private var t
    @Environment(Workspace.self) private var workspace

    var body: some View {
        let isOut = input.direction == .out, isHome = preview.amount.currency == preview.home.currency
        Paper {
            VStack(spacing: 4) {
                Text(t(.lineHome)).font(.row).foregroundStyle(Palette.soft)
                BigAmount(preview.home, out: isOut)
                Text(verbatim: Isolate.natural(input.description)).font(.note).foregroundStyle(Palette.soft)
            }
            .multilineTextAlignment(.center)
            .frame(maxWidth: .infinity)
            .padding(.vertical, 32)
            if !editor.isCorrection { PartTitle(t(.homePreview)) }
            Pairs(rows: rows(isHome: isHome))
            Text(verbatim: notes.joined(separator: ". ")).font(.note).foregroundStyle(Palette.soft)
            Notice()
            if editor.needsReason { ReasonField(editor: editor) }
        } foot: {
            if editor.mayBeLocked {
                ProblemText(t(.lineUnsure))
            } else if let problem = editor.problem {
                ProblemText(problem.text(t))
            }
            TaskButton(t(editor.isCorrection ? .ledgerSave : .actLock)) { await editor.lock() }.buttonStyle(MainButton()).accessibilityIdentifier("lock")
            Button(t(.actEdit)) { editor.change() }.buttonStyle(QuietButton()).disabled(editor.isBusy)
        }
    }
}

private extension ConfirmedPart {
    func rows(isHome: Bool) -> [(label: String, value: String)] {
        var all: [(label: String, value: String)] = [
            (label: t(.fieldDate), value: input.date.map { t.date($0) } ?? ""),
            (label: t(.fieldDirection), value: input.direction.map { t($0.name) } ?? ""),
            (label: t(.lineRateTitle), value: isHome ? t(.lineSame) : t(.lineRate, ["amount": t.amount(preview.amount), "rate": Isolate.leftToRight(preview.rate)])),
        ]
        if !editor.isCorrection, preview.hasFigure, let total = preview.setAside { all.append((label: t(.lineSetaside), value: t.amount(total))) }
        return all
    }

    /// Without a tax figure there is nothing that this entry changes, so nothing is said of it. The figure for a correction would count
    /// the old entry too, so it is left out as well.
    var notes: [String] {
        var all: [String] = []
        if !editor.isCorrection, preview.hasFigure, let change = preview.change { all.append(t(.lineEffect, ["amount": t.amount(change)])) }
        all.append(t(.calYear, ["year": t.taxYear(preview.taxYear, from: workspace.overview.value?.setAside.taxYearStart)]))
        if preview.level != "basic" { all.append(t(.setRates)) }
        return all
    }
}

/// Two payments that look alike, one under the other. Only the person says what they are, and until then nothing is saved.
private struct SamePart: View {
    let editor: LineEditor
    let input: EntryInput
    let preview: EntryPreview
    @Environment(\.wording) private var t

    var body: some View {
        let yes = t(editor.isCorrection ? .sameYesFix : .sameYes)
        Paper {
            VStack(alignment: .leading, spacing: 8) {
                Title(t(.sameTitle))
                Text(t(editor.isCorrection ? .sameWhyFix : .sameWhy)).font(.note).foregroundStyle(Palette.soft)
            }
            PartTitle(t(.sameNew))
            Pairs(rows: rows(preview.amount, input.direction, input.description, input.date))
            ForEach(editor.alike) { other in
                PartTitle(t(.sameOld))
                Pairs(rows: rows(other.amount, other.direction, other.description, other.date, from: place(of: other)))
                // With more than one, the answer has to say which.
                if editor.alike.count > 1 {
                    TaskButton(yes) { await editor.same(as: other.entryId) }.buttonStyle(QuietButton()).disabled(editor.isBusy)
                        .accessibilityLabel(yes + t.comma + t(.ledgerNamed, ["name": Isolate.natural(other.description), "date": t.date(other.date)]))
                }
            }
        } foot: {
            if let problem = editor.problem { ProblemText(problem.text(t)) }
            if editor.alike.count == 1, let other = editor.alike.first {
                TaskButton(yes) { await editor.same(as: other.entryId) }.buttonStyle(MainButton()).disabled(editor.isBusy).accessibilityIdentifier("same")
            }
            TaskButton(t(.sameNo)) { await editor.another() }.buttonStyle(QuietButton()).disabled(editor.isBusy).accessibilityIdentifier("another")
            Button(t(.actEdit)) { editor.change() }.buttonStyle(QuietButton()).disabled(editor.isBusy)
        }
    }

    private func place(of other: Alike) -> String {
        guard let page = other.page else { return t(.sameHand) }
        return Isolate.natural(page.fileName ?? "")
    }

    private func rows(_ amount: Money, _ direction: Direction?, _ description: String, _ date: String?, from place: String? = nil) -> [(label: String, value: String)] {
        var all: [(label: String, value: String)] = [(label: t(.fieldAmount), value: t.amount(amount, out: direction == .out))]
        if !description.isEmpty { all.append((label: t(.fieldDescription), value: Isolate.natural(description))) }
        if let date { all.append((label: t(.fieldDate), value: t.date(date))) }
        if let place { all.append((label: t(.sameWhere), value: place)) }
        return all
    }
}

private struct LockedPart: View {
    let title: Message
    var note: Message?
    var home: Money?
    @Environment(\.wording) private var t
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        Paper {
            Middle(symbol: "checkmark", title: t(title), text: note.map { t($0) })
            if let home { BigAmount(home).frame(maxWidth: .infinity) }
        } foot: { Button(t(.commonDone)) { dismiss() }.buttonStyle(MainButton()).accessibilityIdentifier("done") }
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
                .tint(isCopied ? Palette.carbon : Palette.ink)
            if isCopied { Text(t(.lineCopied)).font(.note).foregroundStyle(Palette.soft) }
        }
    }
}

struct NumberField: View {
    let label: String
    var note: String? = nil
    @Binding var text: String

    var body: some View {
        RuledField(label: label, note: note) {
            TextField(label, text: $text, prompt: Text(verbatim: "")).accessibilityLabel(label)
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
