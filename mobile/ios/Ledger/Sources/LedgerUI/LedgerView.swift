#if canImport(SwiftUI) && canImport(UIKit)
import LedgerCore
import SwiftUI

/// Every locked entry, newest first.
struct LedgerView: View {
    @Environment(\.wording) private var t
    @Environment(Workspace.self) private var workspace

    var body: some View {
        Paper {
            VStack(alignment: .leading, spacing: 8) {
                Title(t(.ledgerTitle))
                Text(t(.ledgerSub)).font(.note).foregroundStyle(Palette.soft)
            }
            Paged(loader: workspace.entries, empty: t(.ledgerEmpty)) { entries in
                ForEach(Month.of(entries)) { month in
                    VStack(alignment: .leading, spacing: 8) {
                        PartTitle(t.month("\(month.id)-01"))
                        Rows(items: month.entries) { entry in Go(value: Route.entry(entry)) { EntryRow(entry: entry) }.accessibilityIdentifier("entry") }
                    }
                }
            }
        }
        .toolbar(.hidden, for: .navigationBar)
        .refreshable { await workspace.entries.load() }
        .task { if workspace.entries.items == nil { await workspace.entries.load() } }
    }
}

/// Neighbours of one month under one heading, in the order they came.
private struct Month: Identifiable {
    let id: String
    var entries: [Entry]

    static func of(_ entries: [Entry]) -> [Month] {
        entries.reduce(into: []) { months, entry in
            let name = String(entry.date.prefix(7))
            if let at = months.firstIndex(where: { $0.id == name }) { months[at].entries.append(entry) } else { months.append(Month(id: name, entries: [entry])) }
        }
    }
}

private struct EntryRow: View {
    let entry: Entry
    @Environment(\.wording) private var t

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            ViewThatFits(in: .horizontal) {
                HStack(alignment: .firstTextBaseline, spacing: 12) { name; Spacer(minLength: 12); amount.fixedSize() }
                VStack(alignment: .leading, spacing: 2) { name; amount }
            }
            Text(details).font(.note).monospacedDigit().foregroundStyle(Palette.soft)
            if entry.replaced {
                Text(t(.ledgerReplaced)).font(.note).foregroundStyle(Palette.soft)
            } else if entry.correctsEntryId != nil {
                Text(t(.ledgerCorrection)).font(.note).foregroundStyle(Palette.soft)
            }
            if let check = entry.check { CheckLabel(check: check).font(.note) }
        }
        .foregroundStyle(entry.replaced ? Palette.soft : Palette.ink)
        .accessibilityElement(children: .combine)
    }

    private var name: some View { Text(verbatim: Isolate.natural(entry.description)).font(.row).strikethrough(entry.replaced) }
    private var amount: some View { Text(t.amount(entry.home, out: entry.direction == .out)).font(.row).monospacedDigit().strikethrough(entry.replaced) }

    private var details: String {
        let date = t.date(entry.date)
        return entry.isHomeCurrency ? date : "\(date)\(t.comma)\(t.amount(entry.amount, out: entry.direction == .out))"
    }
}

private struct CheckLabel: View {
    let check: Entry.Check
    @Environment(\.wording) private var t

    var body: some View {
        Label(t(check.state.name), systemImage: check.state == .checked ? "checkmark.seal" : "questionmark.circle")
            .foregroundStyle(check.state == .checked ? Palette.carbon : Palette.warn)
    }
}

/// One entry, where its rate came from, and what can still be done with it.
struct EntryView: View {
    let opened: Entry
    @Environment(\.wording) private var t
    @Environment(Workspace.self) private var workspace

    /// The entry as the list has it now. It can have been replaced or checked since it was opened.
    private var entry: Entry { workspace.entries.items?.first { $0.id == opened.id } ?? opened }

    var body: some View {
        Paper {
            VStack(spacing: 4) {
                Text(verbatim: Isolate.natural(entry.description)).font(.part)
                BigAmount(entry.home, out: entry.direction == .out)
                Text(verbatim: "\(t.date(entry.date))\(t.comma)\(t(entry.direction.name))").font(.note).foregroundStyle(Palette.soft)
                if entry.replaced { Text(t(.ledgerReplaced)).font(.note).foregroundStyle(Palette.soft) }
                if entry.correctsEntryId != nil { Text(t(.ledgerCorrection)).font(.note).foregroundStyle(Palette.soft) }
            }
            .multilineTextAlignment(.center)
            .frame(maxWidth: .infinity)
            .padding(.vertical, 32)
            TrailPart(entry: entry)
            CheckPart(entry: entry)
            if workspace.canChange, !entry.replaced { CorrectPart(entry: entry) }
        }
        .plainBar(t(.ledgerEntry))
    }
}

private struct TrailPart: View {
    let entry: Entry
    @Environment(\.wording) private var t

    var body: some View {
        Pairs(rows: rows)
        if !entry.isHomeCurrency, entry.fx.isSample { Text(t(.ledgerSample)).font(.note).foregroundStyle(Palette.soft) }
    }

    private var rows: [(label: String, value: String)] {
        var rows: [(String, String)] = []
        if entry.isHomeCurrency {
            rows.append((t(.lineRateTitle), t(.ledgerSourceIdentity)))
        } else {
            rows += [
                (t(.fieldAmount), t.amount(entry.amount, out: entry.direction == .out)), (t(.ledgerRate), Isolate.leftToRight(entry.fx.rate)),
                (t(.ledgerSource), Isolate.natural(entry.fx.source)), (t(.ledgerAsof), t.date(entry.fx.asOf)),
            ]
            if let reason = entry.fx.reason { rows.append((t(.ledgerReason), Isolate.natural(reason))) }
        }
        return rows + [(t(.ledgerCaptured), t.time(entry.lockedAt)), (t(.ledgerAssist), entry.readBy.map(Isolate.leftToRight) ?? t(.ledgerAssistNone))]
    }
}

/// What an accountant thinks of the entry. The owner reads it. The accountant writes it.
private struct CheckPart: View {
    let entry: Entry
    @State private var state: Entry.Check.State? = .checked
    @State private var note = ""
    @Environment(\.wording) private var t
    @Environment(Workspace.self) private var workspace

    var body: some View {
        PartTitle(t(.checkTitle))
        if let check = entry.check {
            VStack(alignment: .leading, spacing: 4) {
                CheckLabel(check: check)
                if let words = check.note { Text(verbatim: Isolate.natural(words)) }
                Text(check.by.map { t(.checkBy, ["name": Isolate.natural($0), "time": t.time(check.at)]) } ?? t.time(check.at)).font(.note).foregroundStyle(Palette.soft)
            }
            .accessibilityElement(children: .combine)
        } else {
            Text(t(.checkNone)).font(.row)
        }
        if !workspace.canChange {
            Choices(options: Entry.Check.State.allCases.map { ($0, t($0.name)) }, chosen: $state)
            RuledField(label: t(.checkNote)) {
                TextField(t(.checkNote), text: $note, prompt: Text(verbatim: ""), axis: .vertical)
            }
            FormButton(title: .checkSave) {
                let problem = await workspace.check(entry, state: state ?? .checked, note: note)
                if problem == nil { note = "" }
                return problem
            }
        }
    }
}

private struct CorrectPart: View {
    let entry: Entry
    @State private var isOpen = false
    @State private var amount = ""
    @Environment(\.wording) private var t
    @Environment(Workspace.self) private var workspace
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        if isOpen {
            Text(t(.ledgerCorrectNote)).font(.note).foregroundStyle(Palette.soft)
            NumberField(label: t(.ledgerNewamount, ["currency": Isolate.leftToRight(entry.amount.currency)]), text: $amount)
            FormButton(title: .ledgerSave, isReady: !Typed.number(amount).isEmpty) {
                let problem = await workspace.correct(entry, amount: amount)
                // Back to the list, where the correction stands beside the old entry.
                if problem == nil { dismiss() }
                return problem
            }
            Button(t(.ledgerCancel)) { isOpen = false }.buttonStyle(QuietButton())
        } else {
            Button(t(.ledgerCorrect)) { isOpen = true }.buttonStyle(QuietButton())
        }
    }
}
#endif
