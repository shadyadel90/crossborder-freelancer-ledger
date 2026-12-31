#if canImport(SwiftUI) && canImport(UIKit)
import LedgerCore
import SwiftUI

/// The first screen: one figure, what waits, and one button. Its figures come from the server in one answer, so they agree with
/// each other.
struct OverviewView: View {
    @Environment(\.wording) private var t
    @Environment(Workspace.self) private var workspace

    var body: some View {
        Paper {
            Loaded(loader: workspace.overview) { overview in
                if overview.isFresh, workspace.capture.items.isEmpty {
                    Middle(symbol: "doc.text", title: t(.homeNone), text: t(workspace.canChange ? .overFresh : .docsEmptyViewer))
                } else {
                    VStack(spacing: 4) {
                        Headline(figures: overview.setAside, id: "setAside")
                        if overview.setAside.figure {
                            Text(t(.overOf, ["amount": t.amount(overview.setAside.receipts, overview.setAside.currency), "year": t.taxYear(overview.setAside.taxYear, from: overview.setAside.taxYearStart)])).font(.note).foregroundStyle(Palette.soft)
                            if let own = overview.setAside.own {
                                Text(t(.taxOwnOn, ["percent": Isolate.leftToRight(Wording.percent(basisPoints: own))])).font(.note).foregroundStyle(Palette.soft)
                            } else if overview.setAside.level == "estimate" {
                                Text(t(.levelEstimate)).font(.note).foregroundStyle(Palette.soft)
                            }
                        }
                    }
                    .multilineTextAlignment(.center)
                    .frame(maxWidth: .infinity)
                    .padding(.top, 56)
                    .padding(.bottom, 32)
                    WaitingPart(overview: overview)
                    IncomePart(overview: overview)
                }
            }
            Notice(showsSample: true)
        } foot: {
            if workspace.canChange { CaptureButton() }
            NavigationLink(t(.navDocuments), value: Route.documents).buttonStyle(QuietButton()).accessibilityIdentifier("documents")
        }
        .navigationTitle(Text(verbatim: t(.navOverview)))
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .principal) { Color.clear.frame(width: 1, height: 1).accessibilityHidden(true) }
            ToolbarItem(placement: .topBarTrailing) {
                NavigationLink(value: Route.account) { Image(systemName: "person").foregroundStyle(Palette.soft) }.accessibilityLabel(t(.accountTitle)).accessibilityIdentifier("account")
            }
        }
        .refreshable { await load() }
        .task { await load() }
    }

    /// Without the suggestions the figure still shows, and their line is left out.
    private func load() async {
        await workspace.overview.load()
        await workspace.suggestions.load()
    }
}

private extension Overview {
    /// Nothing was ever added.
    var isFresh: Bool { waiting.count == 0 && pages.unread == 0 && pages.unreadable == 0 && conversions.isEmpty && !setAside.receipts.isSomeMoney }
}

/// What a person has to look at, one row for each thing.
private struct WaitingPart: View {
    let overview: Overview
    @Environment(\.wording) private var t
    @Environment(Workspace.self) private var workspace

    var body: some View {
        let count = overview.waiting.count, unsent = workspace.capture.items.count
        Card {
            if let first = overview.waiting.lines.first {
                Go(value: Route.page(first.documentId)) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(t(count == 1 ? .overWaitOne : .overWaitOther, ["n": String(count)])).font(.row)
                        Text(verbatim: Isolate.natural(first.fields.description)).font(.note).foregroundStyle(Palette.soft)
                    }
                }
                .accessibilityIdentifier("waiting")
                Rule()
            }
            if unsent > 0 { Go(t(.docsPhone) + t.comma + String(unsent), value: Route.documents); Rule() }
            if overview.questions > 0 {
                // The ledger is another place at the bottom. It marks the entries that have a question.
                Label(t(.overQuestions, ["n": String(overview.questions)]), systemImage: "questionmark.circle").font(.row).foregroundStyle(Palette.warn)
                    .padding(.horizontal, 20).frame(maxWidth: .infinity, minHeight: 64, alignment: .leading)
                Rule()
            }
            if overview.pages.unreadable > 0 { Go(t(.overUnreadable, ["n": String(overview.pages.unreadable)]), value: Route.documents); Rule() }
            if overview.pages.unread > 0 { Go(t(.overUnread, ["n": String(overview.pages.unread)]), value: Route.documents); Rule() }
            if let count = workspace.suggestions.value?.standing.count, count > 0 {
                Go(t(.tipHome, ["n": String(count)]), value: Route.setAside).accessibilityIdentifier("tips")
                Rule()
            }
            if !overview.setAside.figure, overview.setAside.canChoose, workspace.canChange {
                Go(t(t.why(overview.setAside).way), value: Route.setAside).accessibilityIdentifier("choose")
            } else {
                Go(t(.homeMade), value: Route.setAside).accessibilityIdentifier("made")
            }
        }
    }
}

/// Figures and no bars. Drawing a bar to scale means dividing amounts, and the phone does no
/// arithmetic with money.
private struct IncomePart: View {
    let overview: Overview
    @Environment(\.wording) private var t

    var body: some View {
        let home = overview.setAside.currency, income = overview.income
        Fold(title: t(.overIncome)) {
            VStack(alignment: .leading, spacing: 0) {
                Text(t(.overIncomeHome, ["currency": Isolate.leftToRight(home)])).font(.note).foregroundStyle(Palette.soft).padding(.horizontal, 20).padding(.bottom, 8)
                if income.rows.isEmpty { Text(t(.overNothing)).font(.row).padding(.horizontal, 20) }
                ForEach(income.rows) { row in
                    if row.original.isSomeMoney {
                        Pair(t.amount(row.original, row.currency), row.currency == home ? "" : t.amount(row.home, home), strong: true)
                    } else {
                        Pair(Isolate.leftToRight(row.currency), t(.overNothing))
                    }
                    ForEach(Array(zip(income.months, zip(row.byMonth, row.waiting)).enumerated()), id: \.offset) { _, month in
                        let (name, (amount, waiting)) = month
                        if amount.isSomeMoney { Pair(t.month(name), t.amount(amount, home)) }
                        if waiting > 0 { Pair(t.month(name), t(.overDot)) }
                    }
                    Rule()
                }
                if !overview.conversions.isEmpty {
                    PartTitle(t(.overFx)).padding(.horizontal, 20).padding(.top, 16)
                    ForEach(overview.conversions) { item in
                        VStack(alignment: .leading, spacing: 0) {
                            Pair(t.amount(item.amount, out: item.direction == .out), t.amount(item.home, out: item.direction == .out))
                            Text(verbatim: "\(t.date(item.date))\(t.comma)\(Isolate.leftToRight(item.rate))\(t.comma)\(Isolate.natural(item.source))")
                                .font(.note).monospacedDigit().foregroundStyle(Palette.soft).padding(.horizontal, 20)
                        }
                        .accessibilityElement(children: .combine)
                    }
                }
            }
        }
    }
}

/// A line as the reader copied it. All of it is blue, because nobody has checked it.
struct ProposedRow: View {
    let line: ProposedLine
    @Environment(\.wording) private var t

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Beside { name; amount }
            Text(verbatim: "\(date)\(t.comma)\(line.direction.map { t($0.name) } ?? t(.blankDirection))")
                .font(.note).foregroundStyle(Palette.soft)
        }
        .accessibilityElement(children: .combine)
        .accessibilityValue(t(.lineCopied))
    }

    private var name: some View { Text(verbatim: Isolate.natural(line.description)).font(.row).foregroundStyle(Palette.carbon) }

    @ViewBuilder private var amount: some View {
        if let amount = line.amount, let currency = line.currency {
            Text(t.amount(amount, currency, out: line.direction == .out)).monospacedDigit().font(.rowStrong).foregroundStyle(Palette.carbon)
        } else {
            Text(t(line.amount == nil ? .overBlank : .blankCurrency)).font(.row).foregroundStyle(Palette.warn)
        }
    }

    private var date: String {
        line.date.flatMap { Day($0) }.map { t.date($0.text) } ?? t(.blankDate)
    }
}
#endif
