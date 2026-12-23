#if canImport(SwiftUI) && canImport(UIKit)
import LedgerCore
import SwiftUI

/// The first screen. Its figures come from the server in one answer, so they agree with each other.
struct OverviewView: View {
    @Binding var tab: AppTab
    @Environment(\.wording) private var t
    @Environment(Workspace.self) private var workspace

    var body: some View {
        Paper {
            Loaded(loader: workspace.overview) { overview in
                WaitingPart(overview: overview, openDocuments: { tab = .documents })
                SetAsidePart(figures: overview.setAside)
                IncomePart(income: overview.income, home: overview.setAside.currency)
                DatesPart(overview: overview, openDates: { tab = .dates })
                ConversionsPart(conversions: overview.conversions, openLedger: { tab = .ledger })
            }
            Notice(showsSample: true)
        }
        .navigationTitle(t(.navOverview))
        .navigationBarTitleDisplayMode(.inline)
        .refreshable { await workspace.overview.load() }
        .task { await workspace.overview.load() }
    }
}

private struct WaitingPart: View {
    let overview: Overview
    let openDocuments: @MainActor () -> Void
    @Environment(\.wording) private var t

    var body: some View {
        let count = overview.waiting.count
        VStack(alignment: .leading, spacing: 4) {
            Text(count == 0 ? t(.overNone) : t(count == 1 ? .overWaitOne : .overWaitOther, ["n": String(count)]))
                .font(.title2.weight(.semibold))
                .accessibilityAddTraits(.isHeader)
            Text(t(.overSub, ["year": t.taxYear(overview.setAside.taxYear)])).foregroundStyle(Palette.soft)
        }
        .padding(.vertical, 8)
        if count > 0 {
            Text(t(.fieldsNote)).font(.footnote).foregroundStyle(Palette.soft)
            ForEach(overview.waiting.lines) { line in
                NavigationLink(value: Route.page(line.documentId)) { ProposedRow(line: line.fields) }
            }
            if count > overview.waiting.lines.count {
                Text(t(.overMore, ["n": String(count - overview.waiting.lines.count)])).foregroundStyle(Palette.soft)
            }
        } else {
            Text(t(.overNowait)).foregroundStyle(Palette.soft)
        }
        if overview.questions > 0 {
            Label(t(.overQuestions, ["n": String(overview.questions)]), systemImage: "questionmark.circle").foregroundStyle(Palette.stop)
        }
        if overview.pages.unreadable > 0 {
            ProblemText(t(.overUnreadable, ["n": String(overview.pages.unreadable)]))
        }
        if overview.pages.unread > 0 {
            Button(t(.overUnread, ["n": String(overview.pages.unread)]), action: openDocuments).buttonStyle(QuietButton())
        }
    }
}

private struct SetAsidePart: View {
    let figures: SetAside
    @Environment(\.wording) private var t

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            PartTitle(t(.overAside))
            Text(t.amount(figures.setAside, figures.currency)).font(.largeTitle.weight(.semibold).monospacedDigit())
            Text(t(.overOf, ["amount": t.amount(figures.receipts, figures.currency)])).monospacedDigit().foregroundStyle(Palette.soft)
            Text(t(.setRates)).font(.footnote).foregroundStyle(Palette.soft)
        }
        .padding(.vertical, 8)
        NavigationLink(t(.overDetail), value: Route.setAside).frame(minHeight: targetSize)
    }
}

/// Figures and no bars. Drawing a bar to scale means dividing amounts, and the phone does no
/// arithmetic with money.
private struct IncomePart: View {
    let income: Overview.Income
    let home: String
    @Environment(\.wording) private var t

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            PartTitle(t(.overIncome))
            Text(t(.overIncomeHome, ["currency": Isolate.leftToRight(home)])).font(.footnote).foregroundStyle(Palette.soft)
        }
        if income.rows.isEmpty { Text(t(.overNothing)).foregroundStyle(Palette.soft) }
        ForEach(income.rows) { row in
            VStack(alignment: .leading, spacing: 4) {
                if row.original.isSomeMoney {
                    Pair {
                        Text(t.amount(row.original, row.currency)).monospacedDigit()
                    } value: {
                        if row.currency != home { Text(t.amount(row.home, home)).monospacedDigit().fontWeight(.semibold) }
                    }
                } else {
                    Pair(Isolate.leftToRight(row.currency), t(.overNothing))
                }
                DisclosureGroup {
                    ForEach(Array(zip(income.months, zip(row.byMonth, row.waiting)).enumerated()), id: \.offset) { _, month in
                        let (name, (amount, waiting)) = month
                        if amount.isSomeMoney { Pair(t.month(name), t.amount(amount, home)) }
                        if waiting > 0 {
                            Pair { Text(t.month(name)).foregroundStyle(Palette.soft) } value: { Text(t(.overDot)).foregroundStyle(Palette.carbon) }
                        }
                    }
                } label: {
                    Text(t(.overFigures)).frame(minHeight: targetSize)
                }
            }
            .padding(.vertical, 4)
        }
    }
}

private struct DatesPart: View {
    let overview: Overview
    let openDates: @MainActor () -> Void
    @Environment(\.wording) private var t

    var body: some View {
        PartTitle(t(.overDates))
        if overview.deadlines.isEmpty { Text(t(.calEmpty)).foregroundStyle(Palette.soft) }
        ForEach(overview.deadlines) { DeadlineRow(deadline: $0, today: overview.today) }
        Button(t(.overDatesAll), action: openDates).buttonStyle(QuietButton())
    }
}

private struct ConversionsPart: View {
    let conversions: [Overview.Conversion]
    let openLedger: @MainActor () -> Void
    @Environment(\.wording) private var t

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            PartTitle(t(.overFx))
            Text(t(.overFxNote)).font(.footnote).foregroundStyle(Palette.soft)
        }
        if conversions.isEmpty { Text(t(.overFxNone)).foregroundStyle(Palette.soft) }
        ForEach(conversions) { item in
            VStack(alignment: .leading, spacing: 2) {
                Pair {
                    Text(t.amount(item.amount, out: item.direction == .out)).monospacedDigit()
                } value: {
                    Text(t.amount(item.home, out: item.direction == .out)).monospacedDigit().fontWeight(.semibold)
                }
                Text(verbatim: "\(t.date(item.date))\(t.comma)\(Isolate.leftToRight(item.rate))\(t.comma)\(Isolate.natural(item.source))")
                    .font(.footnote).monospacedDigit().foregroundStyle(Palette.soft)
            }
            .accessibilityElement(children: .combine)
        }
        Button(t(.overFxAll), action: openLedger).buttonStyle(QuietButton())
    }
}

/// A line as the reader copied it. All of it is blue, because nobody has checked it.
struct ProposedRow: View {
    let line: ProposedLine
    @Environment(\.wording) private var t

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Pair {
                Text(verbatim: Isolate.natural(line.description)).foregroundStyle(Palette.carbon)
            } value: {
                if let amount = line.amount, let currency = line.currency {
                    Text(t.amount(amount, currency, out: line.direction == .out)).monospacedDigit().fontWeight(.semibold).foregroundStyle(Palette.carbon)
                } else {
                    Text(t(line.amount == nil ? .overBlank : .blankCurrency)).foregroundStyle(Palette.stop)
                }
            }
            Text(verbatim: "\(date)\(t.comma)\(line.direction.map { t($0.name) } ?? t(.blankDirection))")
                .font(.footnote).foregroundStyle(Palette.soft)
        }
        .accessibilityElement(children: .combine)
        .accessibilityValue(t(.lineCopied))
    }

    private var date: String {
        line.date.flatMap { Day($0) }.map { t.date($0.text) } ?? t(.blankDate)
    }
}
#endif
