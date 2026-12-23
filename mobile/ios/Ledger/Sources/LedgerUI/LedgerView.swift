#if canImport(SwiftUI) && canImport(UIKit)
import LedgerCore
import SwiftUI

/// Every locked entry, newest first.
struct LedgerView: View {
    @Environment(\.wording) private var t
    @Environment(Workspace.self) private var workspace

    var body: some View {
        Paper {
            Text(t(.ledgerSub)).foregroundStyle(Palette.soft)
            Paged(loader: workspace.entries, empty: t(.ledgerEmpty)) { entry in
                NavigationLink(value: Route.entry(entry)) { EntryRow(entry: entry) }
            }
        }
        .navigationTitle(t(.ledgerTitle))
        .navigationBarTitleDisplayMode(.inline)
        .refreshable { await workspace.entries.load() }
        .task { if workspace.entries.items == nil { await workspace.entries.load() } }
    }
}

private struct EntryRow: View {
    let entry: Entry
    @Environment(\.wording) private var t

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Pair {
                Text(verbatim: Isolate.natural(entry.description)).strikethrough(entry.replaced)
            } value: {
                Text(t.amount(entry.home, out: entry.direction == .out)).monospacedDigit().fontWeight(entry.replaced ? .regular : .semibold).strikethrough(entry.replaced)
            }
            Text(details).font(.footnote).monospacedDigit().foregroundStyle(Palette.soft)
            if entry.replaced {
                Text(t(.ledgerReplaced)).font(.footnote).foregroundStyle(Palette.soft)
            } else if entry.correctsEntryId != nil {
                Text(t(.ledgerCorrection)).font(.footnote).foregroundStyle(Palette.soft)
            }
            if let check = entry.check { CheckLabel(check: check).font(.footnote) }
        }
        .foregroundStyle(entry.replaced ? Palette.soft : Palette.ink)
        .accessibilityElement(children: .combine)
    }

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
            .foregroundStyle(check.state == .checked ? Palette.good : Palette.stop)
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
            VStack(alignment: .leading, spacing: 4) {
                Text(verbatim: Isolate.natural(entry.description)).font(.title3)
                Text(verbatim: "\(t.date(entry.date))\(t.comma)\(t(entry.direction.name))").foregroundStyle(Palette.soft)
                Text(t.amount(entry.home, out: entry.direction == .out)).font(.title2.weight(.semibold).monospacedDigit())
                if entry.replaced { Text(t(.ledgerReplaced)).foregroundStyle(Palette.soft) }
                if entry.correctsEntryId != nil { Text(t(.ledgerCorrection)).foregroundStyle(Palette.soft) }
            }
            .padding(.vertical, 8)
            .accessibilityElement(children: .combine)
            TrailPart(entry: entry)
            CheckPart(entry: entry)
            if workspace.canChange, !entry.replaced { CorrectPart(entry: entry) }
        }
        .navigationTitle(t(.ledgerEntry))
        .navigationBarTitleDisplayMode(.inline)
    }
}

private struct TrailPart: View {
    let entry: Entry
    @Environment(\.wording) private var t

    var body: some View {
        PartTitle(t(.lineRateTitle))
        if entry.isHomeCurrency {
            Text(t(.ledgerSourceIdentity)).foregroundStyle(Palette.soft)
        } else {
            Pair(t(.fieldAmount), t.amount(entry.amount, out: entry.direction == .out))
            Pair(t(.ledgerRate), Isolate.leftToRight(entry.fx.rate))
            Pair(t(.ledgerSource), Isolate.natural(entry.fx.source))
            if entry.fx.isSample { Text(t(.ledgerSample)).font(.footnote).foregroundStyle(Palette.soft) }
            Pair(t(.ledgerAsof), t.date(entry.fx.asOf))
            if let reason = entry.fx.reason { Pair(t(.ledgerReason), Isolate.natural(reason)) }
        }
        Pair(t(.ledgerCaptured), t.time(entry.lockedAt))
        Pair(t(.ledgerAssist), entry.readBy.map(Isolate.leftToRight) ?? t(.ledgerAssistNone))
    }
}

/// What an accountant thinks of the entry. The owner reads it. The accountant writes it.
private struct CheckPart: View {
    let entry: Entry
    @State private var state = Entry.Check.State.checked
    @State private var note = ""
    @Environment(\.wording) private var t
    @Environment(Workspace.self) private var workspace

    var body: some View {
        PartTitle(t(.checkTitle))
        if let check = entry.check {
            VStack(alignment: .leading, spacing: 4) {
                CheckLabel(check: check)
                if let words = check.note { Text(verbatim: Isolate.natural(words)) }
                Text(check.by.map { t(.checkBy, ["name": Isolate.natural($0), "time": t.time(check.at)]) } ?? t.time(check.at)).font(.footnote).foregroundStyle(Palette.soft)
            }
            .accessibilityElement(children: .combine)
        } else {
            Text(t(.checkNone)).foregroundStyle(Palette.soft)
        }
        if !workspace.canChange {
            Picker(t(.checkTitle), selection: $state) {
                ForEach(Entry.Check.State.allCases, id: \.self) { Text(t($0.name)).tag($0) }
            }
            .pickerStyle(.segmented)
            .frame(minHeight: targetSize)
            RuledField(label: t(.checkNote)) {
                TextField(t(.checkNote), text: $note, prompt: Text(verbatim: ""), axis: .vertical)
            }
            FormButton(title: .checkSave) {
                let problem = await workspace.check(entry, state: state, note: note)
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
            Text(t(.ledgerCorrectNote)).font(.footnote).foregroundStyle(Palette.soft)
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
