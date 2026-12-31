#if canImport(SwiftUI) && canImport(UIKit)
import Accessibility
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
            Beside { name; amount }
            Text(details).font(.note).monospacedDigit().foregroundStyle(Palette.soft)
            if entry.replaced {
                Text(t(entry.voided == nil ? .ledgerReplaced : .ledgerRemoved)).font(.note).foregroundStyle(Palette.soft)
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

    private var entry: Entry { workspace.latest(opened) }

    var body: some View {
        Paper {
            VStack(spacing: 4) {
                Text(verbatim: Isolate.natural(entry.description)).font(.part)
                BigAmount(entry.home, out: entry.direction == .out, struck: entry.replaced).foregroundStyle(entry.replaced ? Palette.soft : Palette.ink)
                Text(verbatim: "\(t.date(entry.date))\(t.comma)\(t(entry.direction.name))").font(.note).foregroundStyle(Palette.soft)
                if let voided = entry.voided {
                    Text(verbatim: "\(t(.ledgerRemoved)): \(Isolate.natural(voided.reason))").font(.note).foregroundStyle(Palette.soft).accessibilityIdentifier("removed")
                    Text(voided.by.map { t(.checkBy, ["name": Isolate.natural($0), "time": t.time(voided.at)]) } ?? t.time(voided.at)).font(.note).foregroundStyle(Palette.soft)
                } else if entry.replaced {
                    Text(t(.ledgerReplaced)).font(.note).foregroundStyle(Palette.soft)
                }
                if entry.correctsEntryId != nil { Text(t(.ledgerCorrection)).font(.note).foregroundStyle(Palette.soft) }
            }
            .multilineTextAlignment(.center)
            .frame(maxWidth: .infinity)
            .padding(.vertical, 32)
            TrailPart(entry: entry)
            CheckPart(entry: entry)
            if workspace.canChange, !entry.replaced {
                NavigationLink(t(.ledgerCorrect), value: Route.correct(entry)).buttonStyle(QuietButton()).accessibilityIdentifier("correct")
                RemovePart(entry: entry)
            }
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
                TextField(t(.checkNote), text: $note, prompt: Text(verbatim: ""), axis: .vertical).accessibilityLabel(t(.checkNote))
            }
            FormButton(title: .checkSave) {
                let problem = await workspace.check(entry, state: state ?? .checked, note: note)
                if problem == nil { note = "" }
                return problem
            }
        }
    }
}

/// For an entry that should not be there. The reason stays with it.
private struct RemovePart: View {
    let entry: Entry
    @State private var isOpen = false
    @State private var reason = ""
    @Environment(\.wording) private var t
    @Environment(Workspace.self) private var workspace

    var body: some View {
        if isOpen {
            PartTitle(t(.removeOpen))
            Text(t(.removeWhat)).font(.note).foregroundStyle(Palette.soft)
            RuledField(label: t(.removeWhy)) {
                TextField(t(.removeWhy), text: $reason, prompt: Text(verbatim: "")).accessibilityLabel(t(.removeWhy)).accessibilityIdentifier("reason")
            }
            .onChange(of: reason) { _, new in if new.count > 200 { reason = String(new.prefix(200)) } } // as many as the server takes
            FormButton(title: .removeGo, isReady: !Typed.text(reason).isEmpty) {
                let problem = await workspace.remove(entry, reason: reason)
                if problem == nil { AccessibilityNotification.Announcement(t(.ledgerRemoved)).post() }
                return problem
            }
            Button(t(.ledgerCancel)) { isOpen = false }.buttonStyle(QuietButton())
        } else {
            Button(t(.removeOpen)) { isOpen = true }.buttonStyle(QuietButton()).accessibilityIdentifier("remove")
        }
    }
}
#endif
